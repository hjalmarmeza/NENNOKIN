import asyncio
import base64
import hashlib
import json
import logging
import os
import platform
import re
import sqlite3
import subprocess
import time
import wave
from collections import OrderedDict
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

import httpx
from cryptography.hazmat.primitives import serialization
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from piper_tts import PiperVoice, SynthesisConfig
from pydantic import BaseModel, Field
from py_vapid import Vapid
from pywebpush import WebPushException, webpush

os.environ.setdefault("OMP_NUM_THREADS", "2")

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("nenno-kin")

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("NENO_DATA_DIR", BASE_DIR / "data"))
CACHE_DIR = Path(os.getenv("NENO_CACHE_DIR", BASE_DIR / "cache"))
MODEL_PATH = Path(os.getenv("NENO_MODEL_PATH", BASE_DIR / "models" / "es_ES-sharvard-medium.onnx"))
VERSES_PATH = Path(os.getenv("NENO_VERSES_PATH", BASE_DIR / "verses_365_rvc.json"))
DB_PATH = DATA_DIR / "neno.db"
VAPID_PATH = DATA_DIR / "vapid.json"
MAX_CACHE_FILES = int(os.getenv("NENO_MAX_CACHE_FILES", "500"))
VAPID_SUBJECT = os.getenv("NENO_VAPID_SUBJECT", "mailto:soporte@nennokin.local")

DATA_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)

SYN_CONFIG = SynthesisConfig(
    speaker_id=0,           # Voz masculina oficial de NENNO KIN (sharvard M=0)
    length_scale=1.05,      # Cadencia serena y clara para adulto mayor
    noise_scale=0.667,
    noise_w_scale=0.8,
    sentence_silence=0.28,  # Respiro natural tras punto
)

FALLBACK_VERSES = [
    "El Señor es mi pastor; nada me faltará. — Salmos 23:1",
    "Todo lo puedo en Cristo que me fortalece. — Filipenses 4:13",
    "Esfuérzate y sé valiente; no temas ni desmayes, porque el Señor tu Dios estará contigo dondequiera que vayas. — Josué 1:9",
]

voice_model: Optional[PiperVoice] = None
synth_lock = asyncio.Lock()
cache_index: OrderedDict[str, float] = OrderedDict()
weather_cache: Dict[str, tuple[float, Optional[dict]]] = {}
verses_list: List[str] = FALLBACK_VERSES
vapid_keys: Dict[str, str] = {}
push_task: Optional[asyncio.Task] = None


# ---------------------------------------------------------------------------
# Database (SQLite WAL)
# ---------------------------------------------------------------------------
def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """CREATE TABLE IF NOT EXISTS sync_records (
                code TEXT PRIMARY KEY,
                meds_json TEXT NOT NULL,
                tz TEXT NOT NULL DEFAULT 'Europe/Madrid',
                updated_at TEXT NOT NULL
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS device_prefs (
                code TEXT PRIMARY KEY,
                theme TEXT NOT NULL DEFAULT 'dia',
                accent TEXT NOT NULL DEFAULT 'auto'
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS messages (
                code TEXT PRIMARY KEY,
                text TEXT NOT NULL,
                at TEXT NOT NULL,
                expires_at REAL NOT NULL
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS consents (
                code TEXT PRIMARY KEY,
                accepted INTEGER NOT NULL,
                version TEXT NOT NULL,
                accepted_at TEXT NOT NULL,
                ua TEXT,
                ip_country TEXT
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS confirmed_doses (
                code TEXT NOT NULL,
                dose_date TEXT NOT NULL,
                dose_time TEXT NOT NULL,
                expires_at REAL NOT NULL,
                PRIMARY KEY (code, dose_date, dose_time)
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS push_subscriptions (
                endpoint TEXT PRIMARY KEY,
                code TEXT NOT NULL,
                p256dh TEXT NOT NULL,
                auth TEXT NOT NULL
            )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS sent_log (
                sent_key TEXT PRIMARY KEY,
                expires_at REAL NOT NULL
            )"""
        )
        conn.commit()


def is_valid_code(code: str) -> bool:
    return bool(re.fullmatch(r"[a-zA-Z0-9_-]{4,40}", code or ""))


# ---------------------------------------------------------------------------
# VAPID Keys & Web Push
# ---------------------------------------------------------------------------
def load_or_create_vapid() -> Dict[str, str]:
    if VAPID_PATH.exists():
        data = json.loads(VAPID_PATH.read_text(encoding="utf-8"))
        if data.get("public_b64") and data.get("private_pem"):
            return data

    v = Vapid()
    v.generate_keys()
    raw_pub = v.public_key.public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    pub_b64 = base64.urlsafe_b64encode(raw_pub).rstrip(b"=").decode("ascii")
    priv_pem = v.private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode("utf-8")
    data = {"public_b64": pub_b64, "private_pem": priv_pem}
    VAPID_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def send_push_sync(sub: dict, payload_obj: dict) -> tuple[bool, int]:
    try:
        resp = webpush(
            subscription_info={
                "endpoint": sub["endpoint"],
                "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]},
            },
            data=json.dumps(payload_obj),
            vapid_private_key=vapid_keys["private_pem"],
            vapid_claims={"sub": VAPID_SUBJECT},
            ttl=300,
        )
        return True, getattr(resp, "status_code", 201)
    except WebPushException as exc:
        status = exc.response.status_code if exc.response is not None else 500
        log.warning("WebPush error HTTP %s: %s", status, exc)
        return False, status
    except Exception as exc:
        log.warning("WebPush unexpected error: %s", exc)
        return False, 500


async def push_to_code(code: str, payload_obj: dict) -> dict:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE code = ?", (code,)
        ).fetchall()

    if not rows:
        return {"sent": 0, "results": []}

    results = []
    stale_endpoints = []
    for row in rows:
        sub = dict(row)
        ok, status = await asyncio.to_thread(send_push_sync, sub, payload_obj)
        results.append({"status": status, "ok": ok})
        if status in (404, 410):
            stale_endpoints.append(sub["endpoint"])

    if stale_endpoints:
        with get_conn() as conn:
            conn.executemany(
                "DELETE FROM push_subscriptions WHERE endpoint = ?",
                [(ep,) for ep in stale_endpoints],
            )
            conn.commit()

    return {"sent": sum(1 for r in results if r["ok"]), "results": results}


# ---------------------------------------------------------------------------
# Clock, Verses, Weather & Summary
# ---------------------------------------------------------------------------
def get_local_clock(tz_name: str = "Europe/Madrid") -> dict:
    try:
        tz = ZoneInfo(tz_name or "Europe/Madrid")
    except Exception:
        tz = ZoneInfo("Europe/Madrid")
    now = datetime.now(tz)
    return {
        "date": now.strftime("%Y-%m-%d"),
        "hhmm": now.strftime("%H:%M"),
        "minutes": now.hour * 60 + now.minute,
    }


def easter_date(year: int) -> date:
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def thanksgiving_date(year: int) -> date:
    nov1 = date(year, 11, 1)
    # weekday(): Monday=0 .. Thursday=3
    offset = (3 - nov1.weekday()) % 7 + 21
    return date(year, 11, 1 + offset)


def get_daily_verse(date_str: Optional[str] = None) -> str:
    d = date.fromisoformat(date_str) if date_str else datetime.now(timezone.utc).date()
    mmdd = d.strftime("%m-%d")

    if mmdd == "01-01":
        return "¡Miren que hago algo nuevo! Ya está sucediendo. Estoy abriendo un camino nuevo para ustedes. — Isaías 43:19"
    if mmdd == "01-02":
        return "Tú coronas el año con tus bondades, y tus huellas derraman abundancia. — Salmos 65:11"
    if mmdd == "12-24":
        return "Hoy les ha nacido en la ciudad de David un Salvador, que es Cristo el Señor. — Lucas 2:11"
    if mmdd == "12-25":
        return "Porque nos ha nacido un niño; y lo llamarán Consejero admirable, Dios fuerte, Padre eterno, Príncipe de paz. — Isaías 9:6"
    if mmdd == "12-31":
        return "El Señor cuidará de ti al salir y al entrar, desde ahora y para siempre. — Salmos 121:8"

    diff_easter = (d - easter_date(d.year)).days
    if diff_easter == -3:
        return "Un mandamiento nuevo les doy: que se amen unos a otros, como yo los he amado. — Juan 13:34"
    if diff_easter == -2:
        return "Sobre él cayó el castigo que nos trajo paz, y por sus heridas fuimos sanados. — Isaías 53:5"
    if diff_easter == -1:
        return "Porque tanto amó Dios al mundo, que dio a su Hijo unigénito, para que todo aquel que cree en él tenga vida eterna. — Juan 3:16"
    if diff_easter == 0:
        return "No está aquí, porque ha resucitado, tal como lo dijo. — Mateo 28:6"

    if d == thanksgiving_date(d.year):
        return "Den gracias a Dios en toda situación, porque esta es su voluntad para ustedes en Cristo Jesús. — 1 Tesalonicenses 5:18"

    day_of_year = d.timetuple().tm_yday
    return verses_list[day_of_year % len(verses_list)]


async def get_weather(lat: float = 40.4168, lon: float = -3.7038) -> Optional[dict]:
    key = f"{lat:.2f},{lon:.2f}"
    cached = weather_cache.get(key)
    now = time.time()
    if cached and (now - cached[0]) < 900:
        return cached[1]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            res = await client.get(
                f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current_weather=true"
            )
            if res.status_code == 200:
                cw = res.json().get("current_weather")
                val = {"temp": round(cw["temperature"]), "code": cw["weathercode"]} if cw else None
                weather_cache[key] = (now, val)
                return val
    except Exception:
        pass
    return cached[1] if cached else None


def describe_weather_and_advice(weather: Optional[dict]) -> str:
    if not weather:
        return "el clima agradable"
    t = weather["temp"]
    c = weather["code"]
    sky = "cielo despejado"
    if c in (51, 53, 55, 61, 63, 65, 80, 81, 82):
        sky = "lluvia"
        advice = "si sales, no olvides llevar paraguas y abrigarte bien"
    elif c in (95, 96, 99):
        sky = "tormenta"
        advice = "es mejor quedarse resguardado en casa"
    elif c in (71, 73, 75, 85, 86):
        sky = "nieve"
        advice = "abrígate muy bien si sales"
    elif c in (45, 48):
        sky = "niebla"
        advice = "ten precaución si sales a caminar"
    elif c in (1, 2, 3):
        sky = "cielo parcialmente nublado"
        advice = "abrígate con una chaqueta cómoda" if t < 12 else "un buen día para dar un paseo"
    elif t < 11:
        advice = "hace fresco, recuerda ponerte un abrigo"
    elif t > 28:
        advice = "hace calor, mantente bien hidratado y evita el sol fuerte"
    else:
        advice = "un clima muy agradable para disfrutar el día"
    return f"{t} grados y {sky}; {advice}"


def build_daily_summary(code: str, clock: dict, weather: Optional[dict], meds_list: list, verse: str) -> str:
    hour = clock["minutes"] // 60
    greeting = "Buenos días" if hour < 12 else "Buenas tardes" if hour < 20 else "Buenas noches"
    intro = "Hoy empezamos el día con" if hour < 12 else "En este momento tenemos"
    farewell = (
        "¡Que tengas un maravilloso día!"
        if hour < 12
        else "¡Que pases una excelente tarde!"
        if hour < 20
        else "¡Que descanses muy bien esta noche!"
    )

    all_slots = []
    for m in meds_list:
        for s in m.get("horas", []):
            all_slots.append({"h": s["h"], "nombre": m["nombre"], "cant": s["cant"]})
    all_slots.sort(key=lambda x: x["h"])

    with get_conn() as conn:
        confirmed_rows = conn.execute(
            "SELECT dose_time FROM confirmed_doses WHERE code = ? AND dose_date = ?",
            (code, clock["date"]),
        ).fetchall()
    confirmed_set = {r["dose_time"] for r in confirmed_rows}

    pending_slots = []
    taken_count = 0
    for slot in all_slots:
        if slot["h"] in confirmed_set:
            taken_count += 1
        else:
            try:
                sh, sm = map(int, slot["h"].split(":"))
                slot_mins = sh * 60 + sm
            except Exception:
                slot_mins = 0
            if hour < 12 or slot_mins >= clock["minutes"] - 30:
                pending_slots.append(slot)

    med_text = ""
    if all_slots:
        if not pending_slots and taken_count > 0:
            med_text = "¡Excelente! Ya completaste todas tus medicinas de hoy. "
        elif not pending_slots:
            med_text = "No tienes medicinas pendientes por el resto del día. "
        elif hour < 12:
            n = len(pending_slots)
            med_text = (
                f"Tenemos para este día {n} {'toma de medicina' if n == 1 else 'tomas de medicina'}, "
                f"empezando a las {pending_slots[0]['h']} con {pending_slots[0]['nombre']}. "
            )
        else:
            n = len(pending_slots)
            med_text = (
                f"Te {'queda 1 toma pendiente' if n == 1 else f'quedan {n} tomas pendientes'} para hoy: "
                f"la próxima es a las {pending_slots[0]['h']}, {pending_slots[0]['nombre']}. "
            )

    parts = verse.split(" — ")
    verse_spoken = f"{parts[1]}: {parts[0]}" if len(parts) == 2 else verse
    return f"{greeting}. Son las {clock['hhmm']}. {intro} {describe_weather_and_advice(weather)}. {med_text}El versículo del día es {verse_spoken} {farewell}"


# ---------------------------------------------------------------------------
# Background Push Scheduler
# ---------------------------------------------------------------------------
async def scheduler_loop() -> None:
    while True:
        try:
            now_ts = time.time()
            with get_conn() as conn:
                conn.execute("DELETE FROM sent_log WHERE expires_at < ?", (now_ts,))
                conn.execute("DELETE FROM confirmed_doses WHERE expires_at < ?", (now_ts,))
                conn.execute("DELETE FROM messages WHERE expires_at < ?", (now_ts,))
                conn.commit()

                codes = conn.execute(
                    "SELECT DISTINCT code FROM push_subscriptions"
                ).fetchall()

            for row in codes:
                code = row["code"]
                with get_conn() as conn:
                    sync_row = conn.execute(
                        "SELECT meds_json, tz FROM sync_records WHERE code = ?", (code,)
                    ).fetchone()
                if not sync_row:
                    continue

                meds_dict = json.loads(sync_row["meds_json"])
                clock = get_local_clock(sync_row["tz"])
                due = []
                for med_id, m in meds_dict.items():
                    for slot in m.get("horas", []):
                        if slot.get("h") == clock["hhmm"]:
                            due.append(
                                {
                                    "id": med_id,
                                    "nombre": m["nombre"],
                                    "paciente": m.get("paciente", "MAMÁ"),
                                    "cantidad": slot.get("cant", 1),
                                }
                            )
                if not due:
                    continue

                sent_key = f"{code}:{clock['date']}:{clock['hhmm']}"
                with get_conn() as conn:
                    already = conn.execute(
                        "SELECT 1 FROM sent_log WHERE sent_key = ?", (sent_key,)
                    ).fetchone()
                    if already:
                        continue
                    conn.execute(
                        "INSERT INTO sent_log (sent_key, expires_at) VALUES (?, ?)",
                        (sent_key, now_ts + 180),
                    )
                    conn.commit()

                body_text = " · ".join(
                    f"{m['nombre']} ({m['cantidad']} {'pastilla' if m['cantidad'] == 1 else 'pastillas'})"
                    for m in due
                )
                await push_to_code(
                    code,
                    {
                        "title": f"⏰ Hora de medicación ({clock['hhmm']})",
                        "body": body_text,
                        "time": clock["hhmm"],
                        "meds": due,
                    },
                )
        except asyncio.CancelledError:
            break
        except Exception as exc:
            log.error("Scheduler error: %s", exc)

        await asyncio.sleep(25)


# ---------------------------------------------------------------------------
# Piper TTS ("Voz de NENNO")
# ---------------------------------------------------------------------------
class BlockItem(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    pause: float = Field(default=0.5, ge=0.0, le=2.0)


class TTSRequest(BaseModel):
    text: Optional[str] = Field(default=None, max_length=1200)
    blocks: Optional[List[BlockItem]] = Field(default=None, max_length=12)
    mode: str = Field(default="auto")


def clean_for_speech(text: str) -> str:
    t = text.strip()
    t = re.sub(r"[☀️💊💌🔔🚨⚠️✓⏰]+", " ", t)
    t = re.sub(r"(\d+):(\d+)", r"\1, \2", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def split_into_blocks(text: str, mode: str = "auto") -> List[BlockItem]:
    cleaned = clean_for_speech(text)
    if not cleaned:
        return []

    if mode == "summary" or "El versículo del día es" in cleaned:
        parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", cleaned) if p.strip()]
        blocks: List[BlockItem] = []
        i = 0
        while i < len(parts):
            chunk = parts[i]
            if i == 0 and len(parts) > 1 and parts[1].lower().startswith("son las"):
                chunk = f"{parts[0]} {parts[1]}"
                i += 1
                blocks.append(BlockItem(text=chunk, pause=0.65))
            elif "versículo del día" in chunk.lower() and ":" in chunk:
                head, tail = chunk.split(":", 1)
                blocks.append(BlockItem(text=head.strip() + ":", pause=0.42))
                if tail.strip():
                    blocks.append(BlockItem(text=tail.strip(), pause=0.72))
            elif i == len(parts) - 1:
                blocks.append(BlockItem(text=chunk, pause=0.0))
            else:
                blocks.append(BlockItem(text=chunk, pause=0.68))
            i += 1
        return blocks

    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", cleaned) if p.strip()]
    return [
        BlockItem(text=p, pause=0.0 if idx == len(parts) - 1 else 0.48)
        for idx, p in enumerate(parts)
    ]


def prune_cache() -> None:
    while len(cache_index) > MAX_CACHE_FILES:
        oldest_key, _ = cache_index.popitem(last=False)
        (CACHE_DIR / f"{oldest_key}.mp3").unlink(missing_ok=True)


def synthesize_to_mp3_sync(blocks: List[BlockItem], out_mp3: Path) -> None:
    if voice_model is None:
        raise RuntimeError("Modelo de voz no cargado")

    sr = voice_model.config.sample_rate
    tmp_wav = out_mp3.with_suffix(".wav")
    try:
        with wave.open(str(tmp_wav), "wb") as wav_file:
            wav_file.setframerate(sr)
            wav_file.setsampwidth(2)
            wav_file.setnchannels(1)
            wav_file.writeframes(b"\x00\x00" * int(sr * 0.12))
            for item in blocks:
                txt = clean_for_speech(item.text)
                if not txt:
                    continue
                voice_model.synthesize_wav(txt, wav_file, syn_config=SYN_CONFIG, set_wav_format=False)
                if item.pause > 0:
                    wav_file.writeframes(b"\x00\x00" * int(sr * item.pause))

        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_wav), "-ac", "1", "-ar", "22050", "-b:a", "64k", str(out_mp3)],
            check=True,
        )
    finally:
        tmp_wav.unlink(missing_ok=True)


async def render_blocks(blocks: List[BlockItem]) -> Path:
    if not blocks:
        raise HTTPException(status_code=400, detail="Texto vacío")

    payload_key = "|".join(f"{b.text}@{b.pause:.2f}" for b in blocks)
    digest = hashlib.sha256(payload_key.encode("utf-8")).hexdigest()[:24]
    mp3_path = CACHE_DIR / f"{digest}.mp3"

    if mp3_path.exists():
        if digest in cache_index:
            cache_index.move_to_end(digest, last=True)
        cache_index[digest] = time.time()
        return mp3_path

    async with synth_lock:
        if not mp3_path.exists():
            t0 = time.perf_counter()
            await asyncio.to_thread(synthesize_to_mp3_sync, blocks, mp3_path)
            log.info("Audio generado %s en %.2fs (%d bytes)", digest, time.perf_counter() - t0, mp3_path.stat().st_size)
        cache_index[digest] = time.time()
        prune_cache()

    return mp3_path


# ---------------------------------------------------------------------------
# App Lifecycle & Routes
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_: FastAPI):
    global voice_model, verses_list, vapid_keys, push_task
    init_db()
    vapid_keys = load_or_create_vapid()

    if VERSES_PATH.exists():
        loaded = json.loads(VERSES_PATH.read_text(encoding="utf-8"))
        if isinstance(loaded, list) and loaded:
            verses_list = loaded

    if MODEL_PATH.exists():
        t0 = time.perf_counter()
        voice_model = PiperVoice.load(str(MODEL_PATH))
        log.info("Voz de NENNO cargada en %.2fs (%s)", time.perf_counter() - t0, MODEL_PATH.name)
    else:
        log.warning("Modelo ONNX no encontrado en %s; TTS deshabilitado hasta descargar.", MODEL_PATH)

    for existing in sorted(CACHE_DIR.glob("*.mp3"), key=lambda p: p.stat().st_mtime):
        cache_index[existing.stem] = existing.stat().st_mtime
    prune_cache()

    push_task = asyncio.create_task(scheduler_loop())
    try:
        yield
    finally:
        if push_task:
            push_task.cancel()
            try:
                await push_task
            except asyncio.CancelledError:
                pass


app = FastAPI(title="NENNO KIN Unified Backend", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"ok": True, "service": "nenno-kin-os", "voice": "Voz de NENNO", "webPush": True}


@app.get("/health")
async def health():
    return {
        "ok": True,
        "service": "nenno-kin-os",
        "voice_ready": voice_model is not None,
        "voice": "Voz de NENNO",
        "model": MODEL_PATH.name,
        "speaker_id": 0,
        "arch": platform.machine(),
        "verses": len(verses_list),
        "cached_clips": len(cache_index),
    }


@app.get("/api/vapid-public-key")
async def get_vapid_public_key():
    return {"publicKey": vapid_keys["public_b64"]}


@app.get("/api/consent/{code}")
async def get_consent(code: str):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM consents WHERE code = ?", (code,)).fetchone()
    if not row:
        return {"accepted": False}
    return {
        "accepted": bool(row["accepted"]),
        "version": row["version"],
        "acceptedAt": row["accepted_at"],
        "ua": row["ua"],
        "ipCountry": row["ip_country"],
    }


@app.post("/api/consent/{code}")
async def post_consent(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    body = await request.json() if (await request.body()) else {}
    accepted = bool(body.get("accepted"))
    version = str(body.get("version") or "2026-12")[:20]
    accepted_at = str(body.get("acceptedAt") or datetime.now(timezone.utc).isoformat())[:40]
    ua = str(body.get("ua") or request.headers.get("user-agent") or "")[:160]
    ip_country = request.headers.get("cf-ipcountry")

    with get_conn() as conn:
        conn.execute(
            """INSERT INTO consents (code, accepted, version, accepted_at, ua, ip_country)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 accepted=excluded.accepted,
                 version=excluded.version,
                 accepted_at=excluded.accepted_at,
                 ua=excluded.ua,
                 ip_country=excluded.ip_country""",
            (code, int(accepted), version, accepted_at, ua, ip_country),
        )
        conn.commit()
    return {"ok": True, "accepted": accepted, "version": version, "acceptedAt": accepted_at, "ua": ua, "ipCountry": ip_country}


@app.get("/api/sync/{code}")
async def get_sync(code: str):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    with get_conn() as conn:
        row = conn.execute("SELECT meds_json, tz, updated_at FROM sync_records WHERE code = ?", (code,)).fetchone()
    if not row:
        return {"meds": {}, "tz": "Europe/Madrid", "updatedAt": None}
    return {"meds": json.loads(row["meds_json"]), "tz": row["tz"], "updatedAt": row["updated_at"]}


@app.put("/api/sync/{code}")
@app.post("/api/sync/{code}")
async def put_sync(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    payload = await request.json()
    meds_input = payload.get("meds") if isinstance(payload.get("meds"), dict) else {}
    clean_meds: Dict[str, Any] = {}
    for med_id, m in meds_input.items():
        if not isinstance(m, dict) or not m.get("nombre"):
            continue
        clean_meds[str(med_id)] = {
            "nombre": str(m["nombre"])[:80],
            "paciente": str(m.get("paciente") or "MAMÁ")[:60],
            "horas": [
                {"h": str(h.get("h") or ""), "cant": float(h.get("cant") or 1)}
                for h in (m.get("horas") or [])[:24]
                if isinstance(h, dict)
            ],
        }
    tz = str(payload.get("tz") or "Europe/Madrid")[:60]
    updated_at = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO sync_records (code, meds_json, tz, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 meds_json=excluded.meds_json, tz=excluded.tz, updated_at=excluded.updated_at""",
            (code, json.dumps(clean_meds, ensure_ascii=False), tz, updated_at),
        )
        conn.commit()
    return {"ok": True, "updatedAt": updated_at, "count": len(clean_meds)}


@app.get("/api/ahora/{code}", response_class=PlainTextResponse)
async def get_ahora(code: str):
    if not is_valid_code(code):
        return PlainTextResponse("Código inválido", status_code=400)
    with get_conn() as conn:
        row = conn.execute("SELECT meds_json, tz FROM sync_records WHERE code = ?", (code,)).fetchone()
    if not row:
        return "No hay medicamentos programados para este código."
    meds_dict = json.loads(row["meds_json"])
    clock = get_local_clock(row["tz"])
    lines = [f"NENNO KIN · {clock['hhmm']}"]
    for m in meds_dict.values():
        horas = ", ".join(s["h"] for s in m.get("horas", []))
        lines.append(f"- {m['nombre']} ({horas})")
    return "\n".join(lines)


@app.post("/api/device/{code}/confirm")
async def confirm_dose(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    body = await request.json() if (await request.body()) else {}
    clock = get_local_clock(body.get("tz") or "Europe/Madrid")
    dose_time = str(body.get("time") or clock["hhmm"])[:10]
    with get_conn() as conn:
        conn.execute(
            """INSERT OR REPLACE INTO confirmed_doses (code, dose_date, dose_time, expires_at)
               VALUES (?, ?, ?, ?)""",
            (code, clock["date"], dose_time, time.time() + 86400),
        )
        conn.commit()
    return {"ok": True}


@app.post("/api/device/{code}/sos")
async def trigger_sos(code: str):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    res = await push_to_code(
        code,
        {
            "title": "🚨 ¡ALERTA SOS EN NENNO KIN!",
            "body": "Se ha pulsado el botón SOS en el dispositivo. Por favor llama ahora.",
            "time": get_local_clock()["hhmm"],
            "meds": [],
        },
    )
    return {"ok": True, **res}


@app.get("/api/device/{code}")
async def get_device_state(
    code: str,
    hour: Optional[int] = Query(default=None),
    lat: float = Query(default=40.4168),
    lon: float = Query(default=-3.7038),
    date_override: Optional[str] = Query(default=None, alias="date"),
):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)

    now_ts = time.time()
    with get_conn() as conn:
        sync_row = conn.execute("SELECT meds_json, tz FROM sync_records WHERE code = ?", (code,)).fetchone()
        pref_row = conn.execute("SELECT theme, accent FROM device_prefs WHERE code = ?", (code,)).fetchone()
        msg_row = conn.execute(
            "SELECT text, at FROM messages WHERE code = ? AND expires_at > ?", (code, now_ts)
        ).fetchone()

    meds_dict = json.loads(sync_row["meds_json"]) if sync_row else {}
    tz = sync_row["tz"] if sync_row else "Europe/Madrid"
    clock = get_local_clock(tz)
    if hour is not None and 0 <= hour <= 23:
        clock["minutes"] = hour * 60 + 15
        clock["hhmm"] = f"{hour:02d}:15"

    meds_list = list(meds_dict.values())
    weather = await get_weather(lat, lon)
    verse = get_daily_verse(date_override or clock["date"])
    summary = build_daily_summary(code, clock, weather, meds_list, verse)

    return {
        "clock": clock,
        "theme": "nocturno" if (pref_row and pref_row["theme"] == "nocturno") else "dia",
        "accent": pref_row["accent"] if pref_row else "auto",
        "verse": verse,
        "weather": weather,
        "summary": summary,
        "message": {"text": msg_row["text"], "at": msg_row["at"]} if msg_row else None,
        "meds": meds_list,
    }


@app.post("/api/theme/{code}")
async def save_theme(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    body = await request.json()
    clean_theme = "nocturno" if body.get("theme") == "nocturno" else "dia"
    accent = str(body.get("accent") or "auto")
    clean_accent = accent if (accent == "auto" or re.fullmatch(r"#[0-9A-Fa-f]{6}", accent)) else "auto"
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO device_prefs (code, theme, accent) VALUES (?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET theme=excluded.theme, accent=excluded.accent""",
            (code, clean_theme, clean_accent),
        )
        conn.commit()
    return {"ok": True, "theme": clean_theme, "accent": clean_accent}


@app.post("/api/message/{code}")
async def save_message(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    body = await request.json()
    msg_text = str(body.get("text") or "")[:40]
    at = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO messages (code, text, at, expires_at) VALUES (?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET text=excluded.text, at=excluded.at, expires_at=excluded.expires_at""",
            (code, msg_text, at, time.time() + 86400),
        )
        conn.commit()
    return {"ok": True, "message": {"text": msg_text, "at": at}}


@app.post("/api/push/subscribe/{code}")
async def push_subscribe(code: str, request: Request):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    sub = await request.json()
    endpoint = sub.get("endpoint")
    keys = sub.get("keys") or {}
    p256dh = keys.get("p256dh")
    auth = keys.get("auth")
    if not endpoint or not p256dh or not auth:
        return JSONResponse({"error": "Suscripción inválida"}, status_code=400)
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO push_subscriptions (endpoint, code, p256dh, auth) VALUES (?, ?, ?, ?)
               ON CONFLICT(endpoint) DO UPDATE SET code=excluded.code, p256dh=excluded.p256dh, auth=excluded.auth""",
            (endpoint, code, p256dh, auth),
        )
        count = conn.execute("SELECT COUNT(*) FROM push_subscriptions WHERE code = ?", (code,)).fetchone()[0]
        conn.commit()
    return {"ok": True, "count": count}


@app.post("/api/push/test/{code}")
async def push_test(code: str):
    if not is_valid_code(code):
        return JSONResponse({"error": "Código inválido"}, status_code=400)
    with get_conn() as conn:
        sync_row = conn.execute("SELECT meds_json, tz FROM sync_records WHERE code = ?", (code,)).fetchone()
    meds_dict = json.loads(sync_row["meds_json"]) if sync_row else {}
    tz = sync_row["tz"] if sync_row else "Europe/Madrid"
    meds_arr = []
    for med_id, m in meds_dict.items():
        if m.get("horas"):
            meds_arr.append(
                {
                    "id": med_id,
                    "nombre": m["nombre"],
                    "paciente": m.get("paciente", "MAMÁ"),
                    "cantidad": m["horas"][0].get("cant", 1),
                }
            )
    body_text = (
        " | ".join(
            f"{m['nombre']} · {m['cantidad']} {'pastilla' if m['cantidad'] == 1 else 'pastillas'}"
            for m in meds_arr
        )
        if meds_arr
        else "Tus avisos de NENNO KIN están activos en este dispositivo."
    )
    res = await push_to_code(
        code,
        {
            "title": "💊 NENNO KIN · Aviso de prueba",
            "body": body_text,
            "time": get_local_clock(tz)["hhmm"],
            "meds": meds_arr,
        },
    )
    return {"ok": True, **res}


@app.get("/tts")
async def tts_get(text: str = Query(..., min_length=1, max_length=1200), mode: str = Query("auto")):
    blocks = split_into_blocks(text, mode)
    mp3_path = await render_blocks(blocks)
    return FileResponse(mp3_path, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=3600"})


@app.post("/tts")
async def tts_post(body: TTSRequest):
    if body.blocks:
        blocks = body.blocks
    elif body.text:
        blocks = split_into_blocks(body.text, body.mode)
    else:
        raise HTTPException(status_code=400, detail="Envía 'text' o 'blocks'")
    mp3_path = await render_blocks(blocks)
    return FileResponse(mp3_path, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=3600"})
