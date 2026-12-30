#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <Wire.h>
#include <driver/i2s.h>
#include <ArduinoJson.h>
#include <LovyanGFX.hpp>
#include "pins.h"

// ============================================================================
// LovyanGFX Display Driver — Waveshare ESP32-S3-Touch-LCD-1.83 (240x284)
// ============================================================================
class LGFX : public lgfx::LGFX_Device {
  lgfx::Panel_ST7789 _panel_instance;
  lgfx::Bus_SPI      _bus_instance;
  lgfx::Light_PWM    _light_instance;
public:
  LGFX(void) {
    {
      auto cfg = _bus_instance.config();
      cfg.spi_host   = SPI2_HOST;
      cfg.spi_mode   = 0;
      cfg.freq_write = 40000000;
      cfg.pin_sclk   = LCD_SCL;
      cfg.pin_mosi   = LCD_SDA;
      cfg.pin_miso   = -1;
      cfg.pin_dc     = LCD_DC;
      _bus_instance.config(cfg);
      _panel_instance.setBus(&_bus_instance);
    }
    {
      auto cfg = _panel_instance.config();
      cfg.pin_cs       = LCD_CS;
      cfg.pin_rst      = LCD_RST;
      cfg.pin_busy     = -1;
      cfg.panel_width  = 240;
      cfg.panel_height = 284;
      cfg.offset_x     = 0;
      cfg.offset_y     = 20;
      cfg.invert       = true;
      _panel_instance.config(cfg);
    }
    {
      auto cfg = _light_instance.config();
      cfg.pin_bl      = LCD_BL;
      cfg.freq        = 44100;
      cfg.pwm_channel = 0;
      _light_instance.config(cfg);
      _panel_instance.setLight(&_light_instance);
    }
    setPanel(&_panel_instance);
  }
};

// Palette (RGB565)
static constexpr uint16_t C_SAND_BG   = 0xF79E; // #FAF9F6
static constexpr uint16_t C_FOREST    = 0x1144; // #112A24
static constexpr uint16_t C_GOLD      = 0xDE33; // #DFC69B
static constexpr uint16_t C_NIGHT_BG  = 0x0841; // OLED near-black
static constexpr uint16_t C_NIGHT_FG  = 0x963F; // Soft sky blue #93C5FD
static constexpr uint16_t C_MUTED     = 0x6B4D; // Slate gray
static constexpr uint16_t C_WHITE     = 0xFFFF;
static constexpr uint16_t C_ALERT_RED = 0x78E3; // Deep crimson alert
static constexpr uint16_t C_GREEN_OK  = 0xD7FA; // Mint confirmation pill
static constexpr uint16_t C_GREEN_TXT = 0x1285; // Deep forest text

// CST816D & Audio Constants
static constexpr uint8_t CST816D_ADDR = 0x15;
static constexpr uint8_t ES8311_ADDR  = 0x18;
static constexpr unsigned long GESTURE_INTERVAL_MS = 1800000UL; // 30 min
static constexpr unsigned long SYNC_INTERVAL_MS    = 15000UL;   // 15 s

LGFX tft;
Preferences prefs;
WebServer setupServer(80);
DNSServer dnsServer;

const char* API_BASE = "https://161-153-197-23.sslip.io/neno";
String familyCode    = "";
String ownerName     = "";
String cityName      = "Tu ciudad";
String tzName        = "Europe/Madrid";
String themeMode     = "dia";
String accentHex     = "auto";
String volumeLevel   = "medio";   // "suave" | "medio" | "alto"
bool   nightDim      = true;
bool   wifiOnline    = false;
bool   lastSyncOk    = false;
String time12Str     = "--:--";
String ampmStr       = "AM";
String hhmm24Str     = "00:00";
String dateStr       = "---";
String fullDateIso   = "";
String verseStr      = "";
String summaryText   = "";
String activeMsg     = "";
String cachedMedsJson = "[]";
int    localMinutes  = 0;
int    weatherTemp   = 20;
bool   setupMode     = false;
bool   needsRedraw   = true;

// Screen / UI state machine
enum UiScreen {
  SCR_CLOCK = 0,
  SCR_MENU,
  SCR_TIMER,
  SCR_MED_ALARM,
  SCR_MESSAGE,
  SCR_FLASHLIGHT,
  SCR_GESTURE
};
UiScreen activeScreen = SCR_CLOCK;
int  carouselIdx      = 0;      // 0:Resumen, 1:Llamame, 2:Timer, 3:Linterna, 4:Volumen, 5:SOS
bool sosHolding       = false;
unsigned long sosTouchStartMs = 0;

// Timer state
long timerRemainingSec = 0;
bool timerRunning      = false;
bool timerDone         = false;
unsigned long lastTimerTickMs = 0;

// Medication queue for current minute + offline confirmation tracking
struct MedAlertItem {
  String nombre;
  String cantText;
  String hora;
};
static constexpr int MAX_DUE_MEDS = 6;
MedAlertItem dueMeds[MAX_DUE_MEDS];
int  dueCount = 0;
int  dueIdx   = 0;
String nextMedFooter = "Sin tomas pendientes";
String lastAlertedMinute = "";
String lastMsgShown = "";
String confirmedOfflineDay = "";
String confirmedOfflineSlots[16];
int    confirmedOfflineCount = 0;
unsigned long medAlarmStartMs = 0;
bool          medEscalated5m  = false;

// Timings & Flash visual
unsigned long lastSyncMs            = 0;
unsigned long lastMinuteTickMs      = 0;
unsigned long lastUserInteractionMs = 0;
unsigned long lastGestureMs         = 0;
unsigned long gestureEndMs          = 0;
unsigned long msgFlashMs            = 0;
bool          msgFlashInvert        = false;
unsigned long btnPressStartMs       = 0;
bool          btnSosTriggered       = false;
int           lastTouchX            = 0;
int           lastTouchY            = 0;
bool          touchDown             = false;
unsigned long touchDownMs           = 0;
int           touchStartX           = 0;

// Forward declarations
void renderActiveScreen();
void drawToastBanner(const String& msg);
void postSimpleEvent(const char* suffix, const String& jsonBody = "{}");

// ============================================================================
// Helpers: Color & Hardware Audio (ES8311 + I2S Chime / Cloud TTS Hook)
// ============================================================================
uint16_t parseHex565(const String& hexStr, uint16_t fallback) {
  if (hexStr.length() != 7 || hexStr[0] != '#') return fallback;
  long rgb = strtol(hexStr.c_str() + 1, nullptr, 16);
  uint8_t r = (rgb >> 16) & 0xFF;
  uint8_t g = (rgb >> 8) & 0xFF;
  uint8_t b = rgb & 0xFF;
  return tft.color565(r, g, b);
}

void initAudioCodec() {
  pinMode(PA_CTRL, OUTPUT);
  digitalWrite(PA_CTRL, HIGH);

  i2s_config_t i2s_cfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX | I2S_MODE_RX),
    .sample_rate = 16000,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 6,
    .dma_buf_len = 256,
    .use_apll = false,
    .tx_desc_auto_clear = true,
    .fixed_mclk = 0
  };
  i2s_pin_config_t pin_cfg = {
    .mck_io_num = I2S_MCLK,
    .bck_io_num = I2S_SCLK,
    .ws_io_num  = I2S_LRCK,
    .data_out_num = I2S_DOUT,
    .data_in_num  = I2S_DIN
  };
  i2s_driver_install(I2S_NUM_0, &i2s_cfg, 0, nullptr);
  i2s_set_pin(I2S_NUM_0, &pin_cfg);

  // Minimal wake sequence on ES8311 DAC over shared I2C
  Wire.beginTransmission(ES8311_ADDR);
  Wire.write(0x00);
  Wire.write(0x80);
  Wire.endTransmission();
}

int getVolumeAmplitude() {
  if (volumeLevel == "suave") return 3200;
  if (volumeLevel == "alto")  return 14500;
  return 8500;
}

uint8_t getTargetBrightness() {
  bool isNightWindow = (themeMode == "nocturno") || (localMinutes >= 1350) || (localMinutes < 420); // >= 22:30 or < 07:00
  if (nightDim && isNightWindow) {
    bool recentlyTouched = (lastUserInteractionMs > 0) && (millis() - lastUserInteractionMs < 20000UL);
    return recentlyTouched ? 135 : 28;
  }
  return 155;
}

void formatMinutesToClock(int totalMin) {
  totalMin = ((totalMin % 1440) + 1440) % 1440;
  int h24 = totalMin / 60;
  int m   = totalMin % 60;
  char buf24[8];
  snprintf(buf24, sizeof(buf24), "%02d:%02d", h24, m);
  hhmm24Str = String(buf24);
  int h12 = h24 % 12;
  if (h12 == 0) h12 = 12;
  char buf12[8];
  snprintf(buf12, sizeof(buf12), "%d:%02d", h12, m);
  time12Str = String(buf12);
  ampmStr = (h24 < 12) ? "AM" : "PM";
}

void playToneChime(int freqHz, int durationMs) {
  const int sampleRate = 16000;
  const int totalSamples = (sampleRate * durationMs) / 1000;
  const float amp = (float)getVolumeAmplitude();
  int16_t buf[128];
  float phase = 0.0f;
  float step = (2.0f * PI * freqHz) / sampleRate;
  int written = 0;

  while (written < totalSamples) {
    int n = min(64, totalSamples - written);
    for (int i = 0; i < n; i++) {
      int16_t val = (int16_t)(sinf(phase) * amp);
      buf[i * 2] = val;
      buf[i * 2 + 1] = val;
      phase += step;
      if (phase >= 2.0f * PI) phase -= 2.0f * PI;
    }
    size_t bytesWritten = 0;
    i2s_write(I2S_NUM_0, buf, n * 4, &bytesWritten, portMAX_DELAY);
    written += n;
  }
}

void playSoftAlertChime() {
  playToneChime(587, 110);
  delay(40);
  playToneChime(880, 160);
}

// URL-encode minimal helper for /tts?text=...
String urlEncode(const String& s) {
  String out;
  const char* hex = "0123456789ABCDEF";
  for (size_t i = 0; i < s.length(); i++) {
    uint8_t c = (uint8_t)s[i];
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      out += (char)c;
    } else if (c == ' ') {
      out += "%20";
    } else {
      out += '%';
      out += hex[(c >> 4) & 0x0F];
      out += hex[c & 0x0F];
    }
  }
  return out;
}

// Plays Oracle Voz de NENNO stream (requires MP3 decoder library on target flash)
void speakWithOracle(const String& text) {
  playSoftAlertChime();
  if (WiFi.status() != WL_CONNECTED || text.isEmpty()) return;
  String ttsUrl = String(API_BASE) + "/tts?text=" + urlEncode(text);
  // Hook point for ESP32-audioI2S (`audio.connecttohost(ttsUrl.c_str())`)
  Serial.printf("[NENNO TTS] %s\n", ttsUrl.c_str());
}

// ============================================================================
// CST816D Capacitive Touch Driver (I2C 0x15)
// ============================================================================
void initTouchCST816D() {
  pinMode(TP_RST, OUTPUT);
  pinMode(TP_INT, INPUT);
  digitalWrite(TP_RST, LOW);
  delay(15);
  digitalWrite(TP_RST, HIGH);
  delay(60);
}

bool readTouchPoint(int& x, int& y) {
  Wire.beginTransmission(CST816D_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)CST816D_ADDR, (uint8_t)5) < 5) return false;

  uint8_t points = Wire.read();
  uint8_t xh = Wire.read();
  uint8_t xl = Wire.read();
  uint8_t yh = Wire.read();
  uint8_t yl = Wire.read();

  if (points == 0) return false;
  x = ((xh & 0x0F) << 8) | xl;
  y = ((yh & 0x0F) << 8) | yl;
  return true;
}

// ============================================================================
// Captive Wi-Fi Portal (NENNO-Setup) — Automatic Popup via DNSServer
// ============================================================================
void sendSetupPageHtml() {
  String savedCode = familyCode.length() ? familyCode : "";
  String page =
    "<!DOCTYPE html><html lang='es'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>NENNO KIN · Wi-Fi</title>"
    "<style>body{font-family:-apple-system,sans-serif;background:#FAF9F6;color:#112A24;margin:0;padding:20px;}"
    ".box{max-width:380px;margin:16px auto;background:#fff;border:1px solid #E5E0D5;border-radius:16px;padding:22px;}"
    "h2{margin:0 0 6px;font-size:20px;}p{color:#525252;font-size:14px;margin:0 0 18px;}"
    "label{display:block;font-size:12px;font-weight:700;margin:12px 0 5px;text-transform:uppercase;color:#64748B;}"
    "input{width:100%;box-sizing:border-box;padding:12px;border:1px solid #CBD5E1;border-radius:10px;font-size:16px;}"
    "button{width:100%;margin-top:20px;padding:14px;background:#112A24;color:#FAF9F6;border:none;border-radius:999px;font-size:16px;font-weight:700;}"
    "</style></head><body><div class='box'>"
    "<h2>Conecta tu NENNO KIN</h2>"
    "<p>Escribe los datos del Wi-Fi de tu casa para empezar.</p>"
    "<form action='/save' method='POST'>"
    "<label>Nombre de tu Wi-Fi</label><input name='ssid' required placeholder='Ej: MiWiFi_Casa'>"
    "<label>Contraseña del Wi-Fi</label><input name='pass' type='password' placeholder='Tu contraseña'>"
    "<label>Código de tu Tarjeta 2</label><input name='code' required value='" + savedCode + "' placeholder='nk-xxxx-xxxx'>"
    "<button type='submit'>Guardar Wi-Fi y Conectar</button></form></div></body></html>";
  setupServer.send(200, "text/html", page);
}

void drawSetupScreen() {
  tft.setBrightness(160);
  tft.fillScreen(C_FOREST);
  tft.drawRoundRect(12, 14, 216, 256, 22, C_GOLD);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(C_GOLD);
  tft.setTextSize(2);
  tft.drawString("CONECTA WI-FI", 120, 72);
  tft.fillRoundRect(30, 102, 180, 44, 10, C_WHITE);
  tft.setTextColor(C_FOREST);
  tft.drawString("NENNO-Setup", 120, 124);
  tft.setTextColor(C_WHITE);
  tft.setTextSize(1);
  tft.drawString("Abre el Wi-Fi de tu movil", 120, 174);
  tft.drawString("y unete sin contrasena", 120, 192);
}

void startSetupPortal() {
  setupMode = true;
  WiFi.mode(WIFI_AP);
  WiFi.softAP("NENNO-Setup");
  dnsServer.start(53, "*", WiFi.softAPIP());

  setupServer.on("/", HTTP_GET, sendSetupPageHtml);
  setupServer.onNotFound(sendSetupPageHtml); // Captive portal catch-all
  setupServer.on("/save", HTTP_POST, []() {
    String s = setupServer.arg("ssid");
    String p = setupServer.arg("pass");
    String c = setupServer.arg("code");
    s.trim();
    c.trim();
    c.toLowerCase();
    prefs.putString("ssid", s);
    prefs.putString("pass", p);
    prefs.putString("code", c);
    setupServer.send(200, "text/html",
      "<html><body style='font-family:sans-serif;text-align:center;padding:40px;background:#FAF9F6;color:#112A24'>"
      "<h2>Guardado correctamente</h2><p>Tu NENNO KIN se esta conectando a tu Wi-Fi...</p></body></html>");
    delay(1200);
    ESP.restart();
  });
  setupServer.begin();
  drawSetupScreen();
}

// ============================================================================
// Offline-resilient Schedule Evaluation & Oracle Cloud Sync
// ============================================================================
bool isSlotConfirmedLocal(const String& hhmm, JsonArray* cloudConfirmed) {
  if (cloudConfirmed) {
    for (JsonVariant v : *cloudConfirmed) {
      if (String(v.as<const char*>()) == hhmm) return true;
    }
  }
  if (confirmedOfflineDay == fullDateIso) {
    for (int i = 0; i < confirmedOfflineCount; i++) {
      if (confirmedOfflineSlots[i] == hhmm) return true;
    }
  }
  return false;
}

void markSlotConfirmedOffline(const String& hhmm) {
  if (confirmedOfflineDay != fullDateIso) {
    confirmedOfflineDay = fullDateIso;
    confirmedOfflineCount = 0;
  }
  for (int i = 0; i < confirmedOfflineCount; i++) {
    if (confirmedOfflineSlots[i] == hhmm) return;
  }
  if (confirmedOfflineCount < 16) {
    confirmedOfflineSlots[confirmedOfflineCount++] = hhmm;
  }
}

void evaluateMedsSchedule(JsonArray medsArr, JsonArray* cloudConfirmed) {
  dueCount = 0;
  int bestDiff = 99999;
  String nextName = "";
  String nextTime = "";
  for (JsonObject m : medsArr) {
    String mName = m["nombre"] | "Aviso";
    JsonArray horas = m["horas"].as<JsonArray>();
    for (JsonObject slot : horas) {
      String sh = slot["h"] | "";
      if (sh.length() < 5) continue;
      int shM = sh.substring(0, 2).toInt() * 60 + sh.substring(3, 5).toInt();
      int cant = slot["cant"] | 1;
      bool conf = isSlotConfirmedLocal(sh, cloudConfirmed);
      if (!conf && sh == hhmm24Str && dueCount < MAX_DUE_MEDS) {
        dueMeds[dueCount].nombre = mName;
        dueMeds[dueCount].cantText = String(cant) + (cant == 1 ? " pastilla" : " pastillas");
        dueMeds[dueCount].hora = sh;
        dueCount++;
      }
      int diff = shM - localMinutes;
      if (diff < 0) diff += 1440;
      if (!conf && diff < bestDiff) {
        bestDiff = diff;
        nextName = mName;
        nextTime = sh;
      }
    }
  }
  nextMedFooter = nextName.length() > 0 ? (nextTime + " · " + nextName) : "Sin tomas pendientes";

  if (dueCount > 0 && hhmm24Str != lastAlertedMinute && activeScreen != SCR_MED_ALARM) {
    lastAlertedMinute = hhmm24Str;
    dueIdx = 0;
    medAlarmStartMs = millis();
    medEscalated5m = false;
    activeScreen = SCR_MED_ALARM;
    speakWithOracle("Es hora de " + dueMeds[0].nombre + ", " + dueMeds[0].cantText);
  }
}

void evaluateOfflineMedsCache() {
  if (cachedMedsJson.isEmpty()) return;
  JsonDocument medsDoc;
  if (deserializeJson(medsDoc, cachedMedsJson) == DeserializationError::Ok) {
    evaluateMedsSchedule(medsDoc.as<JsonArray>(), nullptr);
  }
}

void saveOfflineCacheToPrefs() {
  prefs.putString("theme", themeMode);
  prefs.putString("accent", accentHex);
  prefs.putString("city", cityName);
  prefs.putString("tz", tzName);
  prefs.putString("volume", volumeLevel);
  prefs.putBool("nightDim", nightDim);
  prefs.putString("meds", cachedMedsJson);
  prefs.putInt("lastMin", localMinutes);
  prefs.putString("lastDate", dateStr);
  prefs.putString("fullDate", fullDateIso);
}

void loadOfflineCacheFromPrefs() {
  themeMode      = prefs.getString("theme", "dia");
  accentHex      = prefs.getString("accent", "auto");
  cityName       = prefs.getString("city", "Tu ciudad");
  tzName         = prefs.getString("tz", "Europe/Madrid");
  volumeLevel    = prefs.getString("volume", "medio");
  nightDim       = prefs.getBool("nightDim", true);
  cachedMedsJson = prefs.getString("meds", "[]");
  localMinutes   = prefs.getInt("lastMin", 480);
  dateStr        = prefs.getString("lastDate", "--/--");
  fullDateIso    = prefs.getString("fullDate", "");
  formatMinutesToClock(localMinutes);
  evaluateOfflineMedsCache();
}

void syncWithCloud() {
  wifiOnline = (WiFi.status() == WL_CONNECTED);
  if (!wifiOnline || familyCode.isEmpty()) {
    lastSyncOk = false;
    needsRedraw = true;
    return;
  }
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  String url = String(API_BASE) + "/api/device/" + urlEncode(familyCode);

  if (!http.begin(client, url)) {
    lastSyncOk = false;
    return;
  }
  http.setTimeout(7000);
  int httpCode = http.GET();
  if (httpCode == 200) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (!err) {
      lastSyncOk  = true;
      themeMode   = doc["theme"] | "dia";
      accentHex   = doc["accent"] | "auto";
      cityName    = doc["city"] | "Tu ciudad";
      tzName      = doc["tz"] | "Europe/Madrid";
      ownerName   = doc["ownerName"] | "";
      verseStr    = doc["verse"] | "";
      summaryText = doc["summary"] | "";
      volumeLevel = doc["volume"] | "medio";
      nightDim    = doc["nightDim"].isNull() ? true : doc["nightDim"].as<bool>();

      if (!doc["clock"].isNull()) {
        time12Str    = doc["clock"]["hhmm12"] | "--:--";
        ampmStr      = doc["clock"]["ampm"] | "AM";
        hhmm24Str    = doc["clock"]["hhmm"] | "00:00";
        localMinutes = doc["clock"]["minutes"] | 0;
        lastMinuteTickMs = millis();
        String rawDate = doc["clock"]["date"] | "";
        if (rawDate != fullDateIso) {
          confirmedOfflineDay = rawDate;
          confirmedOfflineCount = 0;
        }
        fullDateIso = rawDate;
        dateStr = rawDate.length() >= 10 ? (rawDate.substring(8, 10) + "/" + rawDate.substring(5, 7)) : rawDate;
      }
      if (!doc["weather"].isNull()) {
        weatherTemp = doc["weather"]["temp"] | 20;
      }

      // Check incoming family message
      String newMsg = "";
      if (!doc["message"].isNull()) {
        newMsg = doc["message"]["text"] | "";
      }
      if (newMsg.length() > 0 && newMsg != activeMsg) {
        activeMsg = newMsg;
        lastMsgShown = newMsg;
        if (activeScreen != SCR_FLASHLIGHT && activeScreen != SCR_MED_ALARM) {
          activeScreen = SCR_MESSAGE;
          speakWithOracle(activeMsg);
        }
      } else if (newMsg.isEmpty() && !activeMsg.isEmpty()) {
        activeMsg = "";
        if (activeScreen == SCR_MESSAGE) activeScreen = SCR_CLOCK;
      }

      JsonArray confArr = doc["confirmedTodayTimes"].as<JsonArray>();
      JsonArray medsArr = doc["meds"].as<JsonArray>();
      cachedMedsJson = "";
      serializeJson(medsArr, cachedMedsJson);
      saveOfflineCacheToPrefs();
      evaluateMedsSchedule(medsArr, &confArr);
      needsRedraw = true;
    }
  } else {
    lastSyncOk = false;
  }
  http.end();
}

void postSimpleEvent(const char* suffix, const String& jsonBody) {
  if (WiFi.status() != WL_CONNECTED || familyCode.isEmpty()) return;
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  String url = String(API_BASE) + suffix;
  url.replace("{code}", urlEncode(familyCode));
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    http.POST(jsonBody);
    http.end();
  }
}

// ============================================================================
// Luxury 240x284 Screen Renderers (Parity with Simulator)
// ============================================================================
void getThemeColors(uint16_t& bg, uint16_t& fg, uint16_t& sub) {
  bool night = (themeMode == "nocturno");
  bg  = night ? C_NIGHT_BG : C_SAND_BG;
  fg  = night ? C_NIGHT_FG : C_FOREST;
  sub = night ? 0x6B5D : C_MUTED;
  if (accentHex != "auto") {
    fg = parseHex565(accentHex, fg);
  }
}

void drawClockScreen() {
  uint16_t bg, fg, sub;
  getThemeColors(bg, fg, sub);
  tft.setBrightness(getTargetBrightness());
  tft.fillScreen(bg);
  tft.setTextDatum(MC_DATUM);

  // Top date + subtle offline Wi-Fi dot when disconnected
  tft.setTextColor(sub);
  tft.setTextSize(2);
  bool online = (WiFi.status() == WL_CONNECTED) && lastSyncOk;
  if (online) {
    tft.drawString(dateStr, 120, 28);
  } else {
    tft.drawString(dateStr, 88, 28);
    tft.fillCircle(164, 28, 4, 0xFB20);
    tft.setTextSize(1);
    tft.setTextColor(0xFB20);
    tft.drawString("Sin Wi-Fi", 198, 28);
  }

  // Center big 12h time + AM/PM
  tft.setTextColor(fg);
  tft.setTextSize(5);
  tft.drawString(time12Str, 108, 108);
  tft.setTextSize(2);
  tft.drawString(ampmStr, 208, 118);

  // Weather + City
  tft.setTextSize(2);
  tft.drawString(String(weatherTemp) + " C", 120, 165);
  tft.setTextColor(sub);
  tft.setTextSize(1);
  tft.drawString(cityName.substring(0, 26), 120, 190);

  // Bottom bar
  tft.drawFastHLine(24, 224, 192, sub);
  tft.setTextColor(fg);
  tft.setTextSize(1);
  tft.drawString(nextMedFooter.substring(0, 32), 120, 250);
}

void drawGestureScreen() {
  tft.fillScreen(C_FOREST);
  tft.fillRoundRect(56, 66, 128, 128, 28, 0x1A3D);
  // Warm horizon smile inside brand emblem
  tft.drawArc(120, 136, 36, 30, 180, 360, C_SAND_BG);
  tft.fillCircle(120, 132, 9, C_GOLD);
  tft.fillRoundRect(92, 152, 56, 6, 3, C_GOLD);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(C_WHITE);
  tft.setTextSize(2);
  tft.drawString(time12Str + " " + ampmStr, 120, 232);
}

void drawCarouselScreen() {
  String volCap = volumeLevel == "suave" ? "Suave" : (volumeLevel == "alto" ? "Alto" : "Medio");
  const char* titles[] = { "Resumen del dia", "Llamame", "Temporizador", "Linterna", "Volumen", "Emergencia SOS" };
  const char* subs[]   = { "O di Hola NENNO", "Aviso a tu familia", "5, 15 o 30 min", "Luz suave nocturna", "Nivel del altavoz", "Manten 2s para SOS" };
  String btns[]        = { "Escuchar ahora", "Enviar aviso", "Abrir", "Encender", "Nivel: " + volCap, "MANTEN 2s SOS" };

  uint16_t bg, fg, sub;
  getThemeColors(bg, fg, sub);
  if (carouselIdx == 5) {
    bg = C_ALERT_RED;
    fg = C_WHITE;
    sub = 0xFD96;
  }
  tft.setBrightness(getTargetBrightness());
  tft.fillScreen(bg);
  tft.setTextDatum(MC_DATUM);

  // Dots & Close button (6 slides)
  for (int i = 0; i < 6; i++) {
    int dx = 28 + i * 14;
    if (i == carouselIdx) tft.fillRoundRect(dx - 5, 22, 12, 6, 3, fg);
    else tft.fillCircle(dx, 25, 3, sub);
  }
  tft.fillCircle(208, 25, 13, sub);
  tft.setTextColor(bg);
  tft.setTextSize(1);
  tft.drawString("X", 208, 25);

  // Left / Right arrows
  tft.fillCircle(24, 136, 16, sub);
  tft.fillCircle(216, 136, 16, sub);
  tft.setTextSize(2);
  tft.drawString("<", 24, 136);
  tft.drawString(">", 216, 136);

  // Center card text
  tft.setTextColor(fg);
  tft.setTextSize(2);
  tft.drawString(titles[carouselIdx], 120, 122);
  tft.setTextColor(sub);
  tft.setTextSize(1);
  tft.drawString(subs[carouselIdx], 120, 150);

  // Bottom primary button
  uint16_t btnFill = (carouselIdx == 5) ? 0xB91C : fg;
  uint16_t btnTxt  = (carouselIdx == 5) ? C_WHITE : bg;
  tft.fillRoundRect(32, 206, 176, 46, 23, btnFill);
  tft.setTextColor(btnTxt);
  tft.setTextSize(2);
  tft.drawString(btns[carouselIdx], 120, 229);
}

void drawTimerScreen() {
  uint16_t bg, fg, sub;
  getThemeColors(bg, fg, sub);
  tft.fillScreen(bg);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(fg);
  tft.setTextSize(2);
  tft.drawString(timerDone ? "TIEMPO LISTO" : "TEMPORIZADOR", 120, 34);

  if (timerRunning || timerDone) {
    long m = timerRemainingSec / 60;
    long s = timerRemainingSec % 60;
    char buf[16];
    snprintf(buf, sizeof(buf), "%02ld:%02ld", m, s);
    tft.setTextSize(5);
    tft.drawString(buf, 120, 126);
    tft.fillRoundRect(40, 206, 160, 44, 22, fg);
    tft.setTextColor(bg);
    tft.setTextSize(2);
    tft.drawString(timerDone ? "Listo" : "Cancelar", 120, 228);
  } else {
    const char* pLbls[4] = { "5 min", "15 min", "30 min", "Cerrar" };
    int xs[4] = { 24, 126, 24, 126 };
    int ys[4] = { 76, 76, 152, 152 };
    for (int i = 0; i < 4; i++) {
      uint16_t bFill = (i == 3) ? sub : C_WHITE;
      uint16_t bTxt  = (i == 3) ? C_WHITE : C_FOREST;
      tft.fillRoundRect(xs[i], ys[i], 90, 62, 14, bFill);
      tft.drawRoundRect(xs[i], ys[i], 90, 62, 14, C_FOREST);
      tft.setTextColor(bTxt);
      tft.setTextSize(2);
      tft.drawString(pLbls[i], xs[i] + 45, ys[i] + 31);
    }
  }
}

void drawMedAlarmScreen() {
  tft.setBrightness(215);
  tft.fillScreen(C_ALERT_RED);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(0xFCA5);
  tft.setTextSize(2);
  String topLabel = medEscalated5m
    ? "2.o aviso · Toca Ya la tome"
    : (String(dueIdx + 1) + " de " + String(dueCount) + " · " + dueMeds[dueIdx].hora);
  tft.drawString(topLabel, 120, 32);

  tft.setTextColor(C_WHITE);
  tft.setTextSize(3);
  tft.drawString(dueMeds[dueIdx].nombre.substring(0, 13), 120, 108);

  tft.fillRoundRect(50, 144, 140, 32, 16, 0x991B);
  tft.setTextSize(2);
  tft.drawString(dueMeds[dueIdx].cantText, 120, 160);

  tft.fillRoundRect(24, 210, 192, 48, 24, C_GREEN_OK);
  tft.setTextColor(C_GREEN_TXT);
  tft.drawString("Ya la tome", 120, 234);
}

void drawMessageScreen() {
  uint16_t bg = msgFlashInvert ? C_GOLD : C_FOREST;
  uint16_t fg = msgFlashInvert ? C_FOREST : C_WHITE;
  tft.setBrightness(200);
  tft.fillScreen(bg);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(msgFlashInvert ? C_FOREST : C_GOLD);
  tft.setTextSize(2);
  tft.drawString("MENSAJE", 120, 32);

  tft.setTextColor(fg);
  tft.setTextSize(2);
  String line1 = activeMsg.substring(0, 18);
  String line2 = activeMsg.length() > 18 ? activeMsg.substring(18, 40) : "";
  tft.drawString(line1, 120, line2.isEmpty() ? 118 : 102);
  if (!line2.isEmpty()) tft.drawString(line2, 120, 134);

  tft.fillRoundRect(16, 206, 98, 46, 23, C_WHITE);
  tft.setTextColor(C_FOREST);
  tft.drawString("Oir", 65, 229);

  tft.fillRoundRect(126, 206, 98, 46, 23, C_GREEN_OK);
  tft.setTextColor(C_GREEN_TXT);
  tft.drawString("Leido", 175, 229);
}

void renderActiveScreen() {
  needsRedraw = false;
  switch (activeScreen) {
    case SCR_FLASHLIGHT:
      tft.setBrightness(255);
      tft.fillScreen(0xFFF8E7);
      break;
    case SCR_GESTURE:   drawGestureScreen();  break;
    case SCR_MENU:      drawCarouselScreen(); break;
    case SCR_TIMER:     drawTimerScreen();    break;
    case SCR_MED_ALARM: drawMedAlarmScreen(); break;
    case SCR_MESSAGE:   drawMessageScreen();  break;
    default:            drawClockScreen();    break;
  }
}

void drawToastBanner(const String& msg) {
  tft.fillRoundRect(20, 18, 200, 34, 17, C_FOREST);
  tft.drawRoundRect(20, 18, 200, 34, 17, C_GOLD);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(C_WHITE);
  tft.setTextSize(1);
  tft.drawString(msg, 120, 35);
  delay(1200);
  needsRedraw = true;
}

// ============================================================================
// Touch Event Handling
// ============================================================================
void handleTap(int x, int y) {
  if (activeScreen == SCR_FLASHLIGHT || activeScreen == SCR_GESTURE) {
    activeScreen = SCR_CLOCK;
    needsRedraw = true;
    return;
  }

  if (activeScreen == SCR_CLOCK) {
    activeScreen = SCR_MENU;
    carouselIdx = 0;
    needsRedraw = true;
    return;
  }

  if (activeScreen == SCR_MED_ALARM) {
    if (y >= 190) {
      markSlotConfirmedOffline(dueMeds[dueIdx].hora);
      postSimpleEvent("/api/device/{code}/confirm",
                      "{\"time\":\"" + dueMeds[dueIdx].hora + "\",\"tz\":\"" + tzName + "\"}");
      dueIdx++;
      if (dueIdx >= dueCount) {
        dueCount = 0;
        medEscalated5m = false;
        activeScreen = SCR_CLOCK;
        evaluateOfflineMedsCache();
        syncWithCloud();
      } else {
        medAlarmStartMs = millis();
        medEscalated5m = false;
      }
      playSoftAlertChime();
      needsRedraw = true;
    }
    return;
  }

  if (activeScreen == SCR_MESSAGE) {
    if (y >= 190 && x < 120) {
      speakWithOracle(activeMsg);
    } else if (y >= 190 && x >= 120) {
      postSimpleEvent("/api/message/{code}/read");
      activeMsg = "";
      activeScreen = SCR_CLOCK;
      playSoftAlertChime();
      needsRedraw = true;
    }
    return;
  }

  if (activeScreen == SCR_TIMER) {
    if (timerRunning || timerDone) {
      if (y >= 190) {
        timerRunning = false;
        timerDone = false;
        timerRemainingSec = 0;
        activeScreen = SCR_CLOCK;
        needsRedraw = true;
      }
      return;
    }
    if (y >= 70 && y <= 142 && x < 120)       { timerRemainingSec = 300;  timerRunning = true; lastTimerTickMs = millis(); }
    else if (y >= 70 && y <= 142 && x >= 120) { timerRemainingSec = 900;  timerRunning = true; lastTimerTickMs = millis(); }
    else if (y >= 145 && y <= 220 && x < 120) { timerRemainingSec = 1800; timerRunning = true; lastTimerTickMs = millis(); }
    else                                      { activeScreen = SCR_CLOCK; }
    needsRedraw = true;
    return;
  }

  if (activeScreen == SCR_MENU) {
    if (y < 55 && x > 180) {
      activeScreen = SCR_CLOCK;
      needsRedraw = true;
      return;
    }
    if (x < 55 && y > 70 && y < 195) {
      carouselIdx = (carouselIdx + 5) % 6;
      needsRedraw = true;
      return;
    }
    if (x > 185 && y > 70 && y < 195) {
      carouselIdx = (carouselIdx + 1) % 6;
      needsRedraw = true;
      return;
    }
    if (y >= 195) {
      if (carouselIdx == 0) {
        speakWithOracle(summaryText.length() ? summaryText : ("Son las " + time12Str + " " + ampmStr));
        activeScreen = SCR_CLOCK;
        drawToastBanner("Reproduciendo resumen...");
      } else if (carouselIdx == 1) {
        postSimpleEvent("/api/device/{code}/callme");
        playSoftAlertChime();
        activeScreen = SCR_CLOCK;
        drawToastBanner("Aviso enviado a familia");
      } else if (carouselIdx == 2) {
        activeScreen = SCR_TIMER;
        needsRedraw = true;
      } else if (carouselIdx == 3) {
        activeScreen = SCR_FLASHLIGHT;
        needsRedraw = true;
      } else if (carouselIdx == 4) {
        volumeLevel = (volumeLevel == "suave") ? "medio" : (volumeLevel == "medio" ? "alto" : "suave");
        prefs.putString("volume", volumeLevel);
        playSoftAlertChime();
        postSimpleEvent("/api/device/{code}/volume", "{\"volume\":\"" + volumeLevel + "\"}");
        needsRedraw = true;
      }
    }
  }
}

void processTouch() {
  int x = 0, y = 0;
  bool pressed = readTouchPoint(x, y);

  if (pressed && !touchDown) {
    touchDown = true;
    touchDownMs = millis();
    lastUserInteractionMs = touchDownMs;
    touchStartX = x;
    lastTouchX = x;
    lastTouchY = y;
    if (activeScreen == SCR_MENU && carouselIdx == 5 && y >= 195) {
      sosHolding = true;
      sosTouchStartMs = millis();
    }
    if (activeScreen == SCR_CLOCK && nightDim) {
      tft.setBrightness(getTargetBrightness());
    }
  } else if (pressed && touchDown) {
    lastTouchX = x;
    lastTouchY = y;
    if (sosHolding && millis() - sosTouchStartMs >= 2000) {
      sosHolding = false;
      touchDown = false;
      postSimpleEvent("/api/device/{code}/sos");
      playSoftAlertChime();
      activeScreen = SCR_CLOCK;
      drawToastBanner("ALERTA SOS ENVIADA");
    }
  } else if (!pressed && touchDown) {
    touchDown = false;
    sosHolding = false;
    int dx = lastTouchX - touchStartX;
    if (activeScreen == SCR_MENU && abs(dx) > 48) {
      carouselIdx = (dx < 0) ? (carouselIdx + 1) % 6 : (carouselIdx + 5) % 6;
      needsRedraw = true;
    } else if (millis() - touchDownMs < 800) {
      handleTap(lastTouchX, lastTouchY);
    }
  }
}

// ============================================================================
// Physical Side Button Handler (1 tap = Flashlight, 3s hold = SOS)
// ============================================================================
void processSideButton() {
  bool isDown = (digitalRead(BTN_BOOT) == LOW) || (digitalRead(BTN_PWR) == LOW);
  if (isDown && btnPressStartMs == 0) {
    btnPressStartMs = millis();
    btnSosTriggered = false;
  } else if (isDown && !btnSosTriggered && (millis() - btnPressStartMs >= 3000)) {
    btnSosTriggered = true;
    postSimpleEvent("/api/device/{code}/sos");
    playSoftAlertChime();
    activeScreen = SCR_CLOCK;
    drawToastBanner("ALERTA SOS ENVIADA");
  } else if (!isDown && btnPressStartMs != 0) {
    unsigned long dur = millis() - btnPressStartMs;
    btnPressStartMs = 0;
    if (!btnSosTriggered && dur < 800) {
      activeScreen = (activeScreen == SCR_FLASHLIGHT) ? SCR_CLOCK : SCR_FLASHLIGHT;
      needsRedraw = true;
    }
  }
}

// ============================================================================
// Setup & Main Loop
// ============================================================================
void setup() {
  Serial.begin(115200);
  pinMode(BTN_BOOT, INPUT_PULLUP);
  pinMode(BTN_PWR, INPUT_PULLUP);
  Wire.begin(I2C_SDA, I2C_SCL);

  initTouchCST816D();
  initAudioCodec();
  tft.init();
  tft.setBrightness(155);

  // Boot splash
  tft.fillScreen(C_FOREST);
  tft.fillRoundRect(75, 72, 90, 90, 22, 0x1A3D);
  tft.drawArc(120, 122, 26, 20, 180, 360, C_SAND_BG);
  tft.fillCircle(120, 118, 7, C_GOLD);
  tft.fillRoundRect(98, 134, 44, 5, 2, C_GOLD);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(C_WHITE);
  tft.setTextSize(2);
  tft.drawString("NENNO KIN", 120, 196);
  delay(1100);

  prefs.begin("nennokin", false);
  String ssid = prefs.getString("ssid", "");
  String pass = prefs.getString("pass", "");
  familyCode  = prefs.getString("code", "");
  loadOfflineCacheFromPrefs();

  if (ssid.isEmpty() || familyCode.isEmpty() || digitalRead(BTN_BOOT) == LOW) {
    startSetupPortal();
    return;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(), pass.c_str());
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 12000) {
    delay(250);
  }
  if (WiFi.status() == WL_CONNECTED) {
    syncWithCloud();
  } else {
    wifiOnline = false;
    lastSyncOk = false;
    evaluateOfflineMedsCache();
  }
  lastSyncMs = millis();
  lastMinuteTickMs = millis();
  lastGestureMs = millis();
  renderActiveScreen();
}

void loop() {
  if (setupMode) {
    dnsServer.processNextRequest();
    setupServer.handleClient();
    processSideButton();
    delay(10);
    return;
  }

  processSideButton();
  processTouch();

  // Offline-safe clock tick (keeps 12h time & local medication schedule running even without Wi-Fi)
  if (millis() - lastMinuteTickMs >= 60000UL) {
    lastMinuteTickMs += 60000UL;
    localMinutes = (localMinutes + 1) % 1440;
    formatMinutesToClock(localMinutes);
    evaluateOfflineMedsCache();
    if (activeScreen == SCR_CLOCK) needsRedraw = true;
  }

  // Progressive 5-minute escalation on the watch before the 15-minute caregiver push alert
  if (activeScreen == SCR_MED_ALARM && !medEscalated5m && (millis() - medAlarmStartMs >= 300000UL)) {
    medEscalated5m = true;
    playSoftAlertChime();
    delay(120);
    speakWithOracle("Segundo aviso, recuerda " + dueMeds[dueIdx].nombre + ", " + dueMeds[dueIdx].cantText);
    needsRedraw = true;
  }

  // Auto re-dim screen brightness after temporary night wake expires
  if (activeScreen == SCR_CLOCK && nightDim && lastUserInteractionMs > 0 && (millis() - lastUserInteractionMs >= 20000UL)) {
    lastUserInteractionMs = 0;
    tft.setBrightness(getTargetBrightness());
  }

  // Timer countdown tick
  if (timerRunning && (millis() - lastTimerTickMs >= 1000)) {
    lastTimerTickMs = millis();
    if (timerRemainingSec > 0) {
      timerRemainingSec--;
      if (activeScreen == SCR_TIMER) needsRedraw = true;
    }
    if (timerRemainingSec <= 0) {
      timerRunning = false;
      timerDone = true;
      activeScreen = SCR_TIMER;
      speakWithOracle("Tu temporizador ha terminado.");
      needsRedraw = true;
    }
  }

  // Gentle visual flash for unread family message
  if (activeScreen == SCR_MESSAGE && (millis() - msgFlashMs >= 900)) {
    msgFlashMs = millis();
    msgFlashInvert = !msgFlashInvert;
    needsRedraw = true;
  }

  // Periodic horizon emblem greeting every 30 minutes
  if (activeScreen == SCR_CLOCK && (millis() - lastGestureMs >= GESTURE_INTERVAL_MS)) {
    lastGestureMs = millis();
    activeScreen = SCR_GESTURE;
    gestureEndMs = millis() + 5000UL;
    needsRedraw = true;
  } else if (activeScreen == SCR_GESTURE && millis() >= gestureEndMs) {
    activeScreen = SCR_CLOCK;
    needsRedraw = true;
  }

  // Sync with Oracle backend every 15 seconds (and immediately on Wi-Fi recovery)
  bool nowConnected = (WiFi.status() == WL_CONNECTED);
  if ((!wifiOnline && nowConnected) || (millis() - lastSyncMs >= SYNC_INTERVAL_MS)) {
    wifiOnline = nowConnected;
    lastSyncMs = millis();
    syncWithCloud();
  }

  if (needsRedraw) renderActiveScreen();
  delay(18);
}
