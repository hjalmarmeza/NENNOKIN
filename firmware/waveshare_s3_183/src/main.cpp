#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <LovyanGFX.hpp>
#include "pins.h"

// ============================================================================
// LovyanGFX Display Driver for Waveshare ESP32-S3-Touch-LCD-1.83 (240x284)
// ============================================================================
class LGFX : public lgfx::LGFX_Device {
  lgfx::Panel_ST7789 _panel_instance;
  lgfx::Bus_SPI      _bus_instance;
  lgfx::Light_PWM    _light_instance;
public:
  LGFX(void) {
    {
      auto cfg = _bus_instance.config();
      cfg.spi_host = SPI2_HOST;
      cfg.spi_mode = 0;
      cfg.freq_write = 40000000;
      cfg.pin_sclk = LCD_SCL;
      cfg.pin_mosi = LCD_SDA;
      cfg.pin_miso = -1;
      cfg.pin_dc   = LCD_DC;
      _bus_instance.config(cfg);
      _panel_instance.setBus(&_bus_instance);
    }
    {
      auto cfg = _panel_instance.config();
      cfg.pin_cs = LCD_CS;
      cfg.pin_rst = LCD_RST;
      cfg.pin_busy = -1;
      cfg.panel_width = 240;
      cfg.panel_height = 284;
      cfg.offset_x = 0;
      cfg.offset_y = 20;
      cfg.invert = true;
      _panel_instance.config(cfg);
    }
    {
      auto cfg = _light_instance.config();
      cfg.pin_bl = LCD_BL;
      cfg.freq = 44100;
      cfg.pwm_channel = 0;
      _light_instance.config(cfg);
      _panel_instance.setLight(&_light_instance);
    }
    setPanel(&_panel_instance);
  }
};

LGFX tft;
Preferences prefs;
WebServer setupServer(80);

const char* API_BASE = "https://161-153-197-23.sslip.io/neno";
String familyCode = "mama-2026";
String currentTheme = "carita";
String currentTimeStr = "00:00";
String currentVerse = "";
String activeMessage = "";
int currentTemp = 22;
bool flashlightOn = false;
bool setupMode = false;

unsigned long lastSyncMs = 0;
unsigned long lastBlinkMs = 0;
bool eyesClosed = false;

// ============================================================================
// Expressive Face & Themes Renderer
// ============================================================================
void drawFace(const char* mood) {
  tft.fillScreen(0x112A24); // Deep forest obsidian
  uint16_t eyeColor = 0xD9F99D; // Soft lime accent

  if (strcmp(mood, "sleep") == 0) {
    tft.drawFastHLine(55, 110, 40, eyeColor);
    tft.drawFastHLine(145, 110, 40, eyeColor);
    tft.setTextColor(0xFAF8F5);
    tft.setTextSize(2);
    tft.setCursor(165, 70);
    tft.print("Zzz");
  } else if (eyesClosed) {
    tft.fillRoundRect(55, 108, 40, 6, 3, eyeColor);
    tft.fillRoundRect(145, 108, 40, 6, 3, eyeColor);
  } else {
    tft.fillRoundRect(55, 85, 40, 50, 14, eyeColor);
    tft.fillRoundRect(145, 85, 40, 50, 14, eyeColor);
  }

  // Smile
  if (strcmp(mood, "happy") == 0) {
    tft.fillCircle(120, 165, 22, eyeColor);
    tft.fillRect(95, 140, 50, 25, 0x112A24);
  } else if (strcmp(mood, "alert") == 0) {
    tft.drawCircle(120, 168, 12, 0xFBBF24);
  } else {
    tft.fillRoundRect(102, 162, 36, 6, 3, eyeColor);
  }

  // Footer Clock & Temp
  tft.setTextColor(0xFAF8F5);
  tft.setTextSize(3);
  tft.setCursor(30, 220);
  tft.print(currentTimeStr);
  tft.setTextSize(2);
  tft.setCursor(160, 226);
  tft.printf("%dC", currentTemp);
}

void drawMinimalClock() {
  tft.fillScreen(0xFAF8F5);
  tft.setTextColor(0x112A24);
  tft.setTextSize(5);
  tft.setCursor(45, 95);
  tft.print(currentTimeStr);
  tft.setTextSize(2);
  tft.setCursor(85, 165);
  tft.printf("Clima: %d C", currentTemp);
}

void toggleFlashlight() {
  flashlightOn = !flashlightOn;
  if (flashlightOn) {
    tft.setBrightness(255);
    tft.fillScreen(0xFFF8E7); // Warm white night light
  } else {
    tft.setBrightness(140);
    drawFace("normal");
  }
}

// ============================================================================
// Wi-Fi Captive Setup Portal (MediClock-Setup)
// ============================================================================
void startSetupPortal() {
  setupMode = true;
  WiFi.softAP("NENNO-Setup");
  tft.fillScreen(0x112A24);
  tft.setTextColor(0xFAF8F5);
  tft.setTextSize(2);
  tft.setCursor(20, 80);
  tft.println("Configura tu NENNO");
  tft.setCursor(20, 120);
  tft.println("Conecta al Wi-Fi:");
  tft.setTextColor(0xD9F99D);
  tft.setCursor(20, 150);
  tft.println("NENNO-Setup");

  setupServer.on("/", []() {
    setupServer.send(200, "text/html",
      "<html><body style='font-family:sans-serif;padding:20px'><h2>Configurar Dispositivo</h2>"
      "<form action='/save' method='POST'>"
      "WiFi SSID:<br><input name='ssid'><br><br>"
      "Password:<br><input name='pass' type='password'><br><br>"
      "Codigo Familiar:<br><input name='code' value='mama-2026'><br><br>"
      "<button type='submit'>Guardar y Conectar</button></form></body></html>");
  });

  setupServer.on("/save", HTTP_POST, []() {
    prefs.putString("ssid", setupServer.arg("ssid"));
    prefs.putString("pass", setupServer.arg("pass"));
    prefs.putString("code", setupServer.arg("code"));
    setupServer.send(200, "text/plain", "Guardado! Reiniciando...");
    delay(1000);
    ESP.restart();
  });

  setupServer.begin();
}

// ============================================================================
// Cloud Sync (/api/device/:code)
// ============================================================================
void syncWithCloud() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(API_BASE) + "/api/device/" + familyCode;
  http.begin(url);
  int code = http.GET();
  if (code == 200) {
    JsonDocument doc;
    if (!deserializeJson(doc, http.getString())) {
      currentTimeStr = doc["clock"]["hhmm"] | "00:00";
      currentTheme   = doc["theme"] | "carita";
      currentVerse   = doc["verse"] | "";
      if (!doc["weather"].isNull()) {
        currentTemp = doc["weather"]["temp"] | 22;
      }
      if (!doc["message"].isNull()) {
        activeMessage = doc["message"]["text"] | "";
      }
    }
  }
  http.end();
}

void triggerSOS() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin(String(API_BASE) + "/api/device/" + familyCode + "/sos");
  http.addHeader("Content-Type", "application/json");
  http.POST("{}");
  http.end();
  drawFace("alert");
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_BOOT, INPUT_PULLUP);
  pinMode(PA_CTRL, OUTPUT);
  digitalWrite(PA_CTRL, HIGH);

  tft.init();
  tft.setBrightness(140);
  // NENNO KIN Boot Splash
  tft.fillScreen(0x112A24);
  tft.fillRoundRect(75, 70, 90, 90, 22, 0x1A3D33);
  tft.fillRoundRect(95, 95, 14, 22, 7, 0xD9F99D);
  tft.drawFastHLine(128, 106, 16, 0xD9F99D);
  tft.fillRoundRect(105, 134, 30, 5, 2, 0xD9F99D);
  tft.setTextColor(0xFAF8F5);
  tft.setTextSize(2);
  tft.setCursor(66, 180);
  tft.print("NENNO KIN");
  delay(1200);
  prefs.begin("careos", false);

  String ssid = prefs.getString("ssid", "");
  String pass = prefs.getString("pass", "");
  familyCode  = prefs.getString("code", "mama-2026");

  if (ssid.isEmpty()) {
    startSetupPortal();
    return;
  }

  WiFi.begin(ssid.c_str(), pass.c_str());
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 12000) {
    delay(250);
  }
  if (WiFi.status() != WL_CONNECTED) {
    startSetupPortal();
    return;
  }

  syncWithCloud();
  drawFace("happy");
}

void loop() {
  if (setupMode) {
    setupServer.handleClient();
    return;
  }

  // Long press BOOT (3s) -> SOS Alert
  if (digitalRead(BTN_BOOT) == LOW) {
    unsigned long pressed = millis();
    while (digitalRead(BTN_BOOT) == LOW) {
      if (millis() - pressed > 3000) {
        triggerSOS();
        delay(2000);
        break;
      }
      delay(50);
    }
  }

  // Sync every 60 seconds
  if (millis() - lastSyncMs > 60000) {
    lastSyncMs = millis();
    syncWithCloud();
    if (!flashlightOn) {
      if (currentTheme == "minimal") drawMinimalClock();
      else drawFace("normal");
    }
  }

  // Natural blinking animation every 4 seconds
  if (!flashlightOn && currentTheme == "carita" && millis() - lastBlinkMs > 4000) {
    lastBlinkMs = millis();
    eyesClosed = true;
    drawFace("normal");
    delay(120);
    eyesClosed = false;
    drawFace("normal");
  }
}
