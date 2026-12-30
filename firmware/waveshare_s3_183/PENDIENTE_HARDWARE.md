# Pendientes físicos al recibir el Waveshare ESP32-S3-Touch-LCD-1.83

Lista de verificación para completar, compilar (`PlatformIO`) y probar en la placa real en cuanto llegue la primera unidad:

- [ ] **1. Voz real de NENNO (`/tts` MP3 en altavoz `ES8311`)**
  - Añadir librería decodificadora MP3 (`ESP32-audioI2S` o equivalente) en `platformio.ini`.
  - Cargar secuencia completa de registros I2C del códec `ES8311` (volumen hardware, ganancia y ruta I2S) en `initAudioCodec()`.
  - Conectar `speakWithOracle()` al stream `GET /tts?text=...` aplicando la escala real de los 3 niveles de volumen (`Suave`, `Medio`, `Alto`).

- [ ] **2. Avisos de cuidado del hogar (`12:30` / `22:00`) y cumpleaños en pantalla del reloj**
  - Leer `homeCareEnabled`, `homeCarePrompts` y `todayDates` desde `GET /api/device/{code}` en `main.cpp`.
  - Mostrar y locutar en el reloj los avisos rotativos de cocina/puerta a las `12:30 PM` y `10:00 PM` y una tarjeta festiva cuando haya cumpleaños en `todayDates`.

- [ ] **3. Palabra de activación por voz («Hola NENNO»)**
  - Configurar captura de audio por el ADC `ES7210` (doble micrófono) e integrar detección local (*wake word*) «Hola NENNO» para disparar el resumen del día sin tocar la pantalla.
  - Calibrar sensibilidad con ruido ambiente real (dormitorio vs cocina).

- [ ] **4. Registro automático de actividad al tocar el reloj**
  - Llamar a `POST /api/device/{code}/activity` de forma no bloqueante cada vez que el usuario interactúe con la pantalla táctil o botón lateral (además de tomas y mensajes), evitando falsos avisos matinales.

- [ ] **5. Detalles visuales y calibración física en pantalla (`ST7789P` + `CST816D`)**
  - Convertir el pie de «próxima toma» en `drawClockScreen()` a formato **12h** (`8:00 PM`) en lugar de `20:00`.
  - Dibujar icono gráfico del clima junto a la temperatura en `drawClockScreen()`.
  - Validar en el hardware real: orientación exacta, sensibilidad táctil `CST816D`, pin `BTN_BOOT` / `BTN_PWR` y legibilidad del nivel mínimo de brillo nocturno (`getTargetBrightness()`).
