import { lightLab } from './lightLab.ts'
import type { Target } from './hardware.ts'
export function climateLab(target: Target) {
  const p = lightLab(target)
  p.name = 'Climate alarm'
  p.circuit.blocks![0].name = 'SHT40 Sensor (Adafruit SHT40)'
  p.code = `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27,16,2);
const int alarmRH = 70;

byte checksum(byte a, byte b) {
  byte crc = 255;
  for (int i=0; i<2; i++) {
    crc ^= i ? b : a;
    for (int j=0; j<8; j++)
      crc = (crc << 1) ^ ((crc & 128) ? 0x31 : 0);
  }
  return crc;
}
void setup() {
  Serial.begin(9600);
  Wire.begin();
  lcd.init();
  lcd.backlight();
}
void loop() {
  Wire.beginTransmission(0x44);
  Wire.write(0xFD);
  int status = Wire.endTransmission();
  delay(12);
  if (status || Wire.requestFrom(0x44, 6) != 6) {
    Serial.println("Check sensor or timing");
    delay(300);
    return;
  }
  byte d[6];
  for (int i=0; i<6; i++) d[i] = Wire.read();
  if (checksum(d[0],d[1]) != d[2] || checksum(d[3],d[4]) != d[5]) {
    Serial.println("Bad sensor frame");
    delay(300);
    return;
  }
  float t = -45 + 175.0 * (256UL*d[0]+d[1]) / 65535;
  float rh = -6 + 125.0 * (256UL*d[3]+d[4]) / 65535;
  Serial.print("temp_C:");
  Serial.print(t);
  Serial.print(" rh:");
  Serial.println(rh);
  lcd.setCursor(0,0);
  lcd.print("Humidity ");
  lcd.print(int(rh+0.5));
  lcd.print("%  ");
  lcd.setCursor(0,1);
  lcd.print(int(rh+0.5)>=alarmRH ? "HIGH HUMIDITY" : "Normal       ");
  delay(300);
}
`
  return p
}
