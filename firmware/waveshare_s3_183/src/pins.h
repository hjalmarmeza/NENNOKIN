#pragma once

// Display ST7789P (240x284)
#define LCD_DC   4
#define LCD_CS   5
#define LCD_SCL  6
#define LCD_SDA  7
#define LCD_RST  38
#define LCD_BL   40

// Touch CST816D + I2C Bus (PMIC, RTC, IMU, Audio)
#define I2C_SDA  15
#define I2C_SCL  14
#define TP_RST   39
#define TP_INT   13

// Audio Codec ES8311 + Dual Mic ADC ES7210 (I2S)
#define I2S_MCLK 16
#define I2S_SCLK 9
#define I2S_LRCK 45
#define I2S_DOUT 10
#define I2S_DIN  8
#define PA_CTRL  46

// Buttons
#define BTN_BOOT 0
#define BTN_PWR  41
