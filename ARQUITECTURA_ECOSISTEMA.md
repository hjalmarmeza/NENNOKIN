# Arquitectura del Ecosistema — MediClock Care OS

Plataforma integral de cuidado, compañía y medicación para adultos mayores, compuesta por **3 capas** conectadas en tiempo real sin cuotas mensuales de servidores.

---

## 1. Diagrama General

```mermaid
flowchart LR
    subgraph Familia["📱 App Web PWA (iPhone / Android / Mac)"]
        UI["MediClock Web<br/>(GitHub Pages)"]
    end

    subgraph Nube["☁️ Cloudflare Free Tier"]
        Worker["Worker: mediclock-sync<br/>API REST + Cron (* * * * *)"]
        KV["Cloudflare KV<br/>Horarios, Mensajes, Versículos, Logs"]
        Clima["Open-Meteo API<br/>(Clima gratuito sin key)"]
        Push["Web Push (VAPID)<br/>Alertas al móvil del hijo"]
    end

    subgraph Hardware["⌚ Dispositivo Físico (Waveshare ESP32-S3-Touch-LCD-1.83)"]
        ESP["ESP32-S3-N16R8<br/>(Wi-Fi + 16MB Flash + 8MB PSRAM)"]
        UI_HW["Pantalla Táctil 1.83&quot;<br/>ST7789P + CST816D"]
        Audio["Audio & Voz<br/>Codec ES8311 + Mic AEC ES7210"]
        Sensores["Sensores<br/>RTC PCF85063 + IMU QMI8658 + PMIC AXP2101"]
    end

    UI <-->|HTTPS JSON| Worker
    Worker <--> KV
    Worker -->|Consulta clima| Clima
    Worker -->|Push SOS / Toma no confirmada| Push
    Push --> UI
    ESP <-->|HTTPS JSON cada 60s + eventos| Worker
    ESP --- UI_HW
    ESP --- Audio
    ESP --- Sensores
```

---

## 2. Las 3 Capas del Sistema

### Capa A: Dispositivo Físico (`Waveshare ESP32-S3-Touch-LCD-1.83`)
* **Sistema operativo / Firmware:** C++ (ESP-IDF / Arduino + LVGL para interfaz táctil fluida).
* **Módulos internos del firmware:**
  1. **Wi-Fi Provisioning (`MediClock-Setup`):** Al encender por primera vez (o mantener botón `BOOT`), levanta un portal web local para configurar Wi-Fi de casa, ciudad y **Código Familiar** desde cualquier celular.
  2. **Reloj & Modo Noche (`RTC PCF85063`):** Mantiene hora y fecha exactas incluso sin internet temporalmente; reduce brillo automáticamente de noche y despierta al tocar pantalla o detectar movimiento (`IMU QMI8658`).
  3. **Motor de Medicación (Offline-first):** Descarga la agenda del día en memoria local; aunque se caiga el Wi-Fi, **sigue sonando a la hora exacta**.
  4. **Audio & Comandos de Voz (`ES8311` + `ES7210` + `ESP-SR`):**
     * Comandos locales sin IA: *"Ya la tomé"*, *"Qué me toca"*, *"Hora y clima"*, *"Versículo"*, *"Ayuda"*.
     * Respuestas con audios cortos almacenados en los 16 MB Flash (trompeta, confirmaciones, alertas).
  5. **Botón SOS:** Pulsación larga (3s) o botón táctil `SOS` → envía alerta inmediata al Cloudflare Worker.
  6. **Actualizaciones OTA:** Descarga nuevas versiones del firmware por Wi-Fi sin cables.

### Capa B: Nube Gratuita (`Cloudflare Worker + KV`)
* **Worker actual:** `https://mediclock-sync.lumie.workers.dev`
* **Endpoints del ecosistema:**
  * `GET / PUT /api/sync/:code` — Sincroniza medicamentos, horas, zona horaria y ciudad.
  * `GET /api/device/:code` — Payload ligero optimizado para el ESP32-S3 (próximas tomas + clima actual de Open-Meteo + versículo del día + mensajes pendientes).
  * `POST /api/device/:code/confirm` — El dispositivo reporta `"Ya la tomé"` (registra en historial).
  * `POST /api/device/:code/sos` — Dispara Web Push urgente (y opcionalmente webhook a WhatsApp/Telegram) al celular del cuidador.
  * `POST /api/message/:code` — El hijo envía un mensaje corto de texto/saludo para que aparezca y suene en la mesita.
  * **Cron (`* * * * *`):** Verifica tomas pendientes; si pasan 15 min sin confirmación del dispositivo, envía **Web Push al cuidador**.

### Capa C: App Web de Control (`MediClock PWA` en GitHub Pages)
* **URL:** `https://hjalmarmeza.github.io/Mediclock/`
* **Rol:** Panel del cuidador/hijo (iPhone, Android o PC) para:
  * Configurar medicinas, dosis y fotos.
  * Ver el historial de tomas confirmadas desde el dispositivo.
  * Enviar mensajes de saludo al dispositivo.
  * Recibir alertas Web Push si hay un SOS o una toma olvidada.

---

## 3. Plan de Implementación por Fases

1. **Fase 1 (Completada):** App web MediClock + Cloudflare Worker + KV + Web Push.
2. **Fase 2 (Al llegar el Waveshare):** Firmware base en ESP32-S3 (pantalla táctil, reloj RTC, altavoz, conexión Wi-Fi y lectura de `/api/device/:code`).
3. **Fase 3:** Comandos de voz locales (`ESP-SR`), clima (Open-Meteo), 365 versículos y confirmación táctil/voz.
4. **Fase 4 (Producto vendible):** Portal `MediClock-Setup`, alerta SOS, aviso al hijo por toma olvidada y actualizaciones OTA.
