import { createBlock } from './blocks.ts'
import type { Circuit } from './circuit.ts'
import type { Target } from './hardware.ts'
import type { Project } from './project.ts'
export function lightLab(target: Target): Project {
  const esp = target === 'esp32'
  const c: Circuit = { target, layout: { uno: [-42, 0], bread: [27, 0] }, parts: [], blocks: [] }
  for (const name of ['BH1750 Light Sensor (GY-302)', '16x2 I2C LCD']) {
    const b = createBlock(c, { name })
    c.blocks!.push({ ...b, x: 26, z: b.id === 'U1' ? -44 : 44 })
  }
  const board = ['3V3', 'GND1', esp ? 'IO21' : 'A4', esp ? 'IO22' : 'A5']
  board.forEach((pin, i) => {
    for (const [j, from] of [pin, 'U1:' + (i + 1), 'U2:' + (i + 1)].entries()) {
      c.parts.push({
        id: 'bus' + i + j,
        kind: 'wire',
        a: from,
        b: 'ace'[j] + (3 + i * 4),
        color: ['#ec2722', '#242226', '#217aff', '#16a061'][i],
        ohms: 0,
      })
    }
  })
  return {
    name: 'I²C light meter',
    circuit: c,
    code: `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  Serial.begin(9600);
  Wire.begin();
  lcd.init();
  lcd.backlight();
  Wire.beginTransmission(0x23);
  Wire.write(0x10);
  Wire.endTransmission();
  delay(180);
}

void loop() {
  if (Wire.requestFrom(0x23, 2) == 2) {
    int highByte = Wire.read();
    int lux = (highByte * 256 + Wire.read()) / 1.2;
    Serial.print("lux:");
    Serial.println(lux);
    lcd.setCursor(0, 0);
    lcd.print("Ambient light");
    lcd.setCursor(0, 1);
    lcd.print(lux);
    lcd.print(" lx    ");
  } else {
    Serial.println("Check SDA, SCL and address");
  }
  delay(250);
}
`,
  }
}
