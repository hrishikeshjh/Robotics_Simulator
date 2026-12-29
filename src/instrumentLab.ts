import { instruments, busPins } from './instruments.ts'
import { createBlock, terminal } from './blocks.ts'
import type { Circuit } from './circuit.ts'
import type { Target } from './hardware.ts'
import type { Project } from './project.ts'

// The example first selects a register or sends a measurement command, then
// prints the bytes in transfer order. Delays advance the simulated clock.
type Transfer = { write: number[][]; count: number; ms?: number; tip: string }
const sequence: Record<string, Transfer> = {
  ADS1115: {
    write: [[1, 0xc3, 0x83], [0]],
    count: 2,
    ms: 10,
    tip: 'AIN0 to ground, ±4.096 V range. One count is 125 µV.',
  },
  AHT20: {
    write: [[0xac, 0x33, 0]],
    count: 6,
    ms: 85,
    tip: 'Status followed by two packed 20-bit humidity and temperature samples.',
  },
  BME280: {
    write: [[0xfa]],
    count: 5,
    tip: 'Three raw temperature bytes and a normalized 16-bit humidity sample.',
  },
  BMP180: {
    write: [[0xf4, 0x2e], [0xf6]],
    count: 2,
    ms: 5,
    tip: 'Uncompensated temperature word. The preview uses synthetic calibration.',
  },
  'Grove AMG': { write: [[0xb6]], count: 4, tip: 'Two center pixels. Each little-endian count is 0.25 °C.' },
  'Grove Digital': { write: [[0x88]], count: 2, tip: 'Simulation lux word, least significant byte first.' },
  'Grove Gesture': { write: [[0x43]], count: 2, tip: 'Change the gesture flag in the inspector.' },
  MAX30102: {
    write: [[7]],
    count: 6,
    tip: 'Synthetic red and IR samples. The pulse control sets the waveform frequency.',
  },
  MLX90614: {
    write: [[7]],
    count: 2,
    tip: 'Object temperature. Multiply the little-endian word by 0.02, then subtract 273.15.',
  },
  SCD41: {
    write: [[0x21, 0xb1]],
    count: 9,
    ms: 5010,
    tip: 'Three words, each with a checksum. The first word is simulated CO2 in ppm.',
  },
  SparkFun: {
    write: [[5, 0x90]],
    count: 4,
    tip: 'Center pixels in a simulated thermal field. Big-endian hundredths of a degree.',
  },
  VL53L0X: { write: [[0x1e]], count: 2, tip: 'Range in millimetres, most significant byte first.' },
  Adafruit: {
    write: [[0, 63, 0, 6, 0, 2, 0, 91, 0, 79]],
    count: 0,
    tip: 'Inspect the LED backpack to see 01:23.',
  },
  MCP23017: {
    write: [[0, 0], [18, 0x55], [18]],
    count: 1,
    tip: 'Port A alternates HIGH and LOW across its eight outputs. Probe GPA0 and GPA1.',
  },
  PCF8574: { write: [[0xfe]], count: 1, tip: 'P0 sinks current. Other pins are released.' },
  PCF8575: { write: [[0xfe, 0x7f]], count: 2, tip: 'P0 and P15 sink current. Other pins are released.' },
  PCA9685: {
    write: [[6, 0, 0, 0, 8], [6]],
    count: 4,
    tip: 'Probe PWM0. Its average voltage is half the logic rail.',
  },
  TCA9548A: {
    write: [[1]],
    count: 1,
    tip: 'Channel zero is selected. Connect another device to SD0 and SC0.',
  },
}
export function instrumentLab(name: keyof typeof instruments, target: Target): Project {
  const transfer = Object.entries(sequence).find(([prefix]) => name.startsWith(prefix))![1]
  const c: Circuit = { target, parts: [], blocks: [], layout: { uno: [-46, -4], bread: [26, 38] } }
  const b = createBlock(c, { name })
  c.blocks!.push({ ...b, x: 28, z: -12 })
  const esp = target === 'esp32'
  const pins = [0, ...busPins(b)]
  function wire(index: number, dest: string) {
    c.parts.push({
      kind: 'wire',
      id: 'wire' + index,
      a: terminal(b, index),
      b: dest,
      ohms: 0,
      color: ['#da3535', '#182336', '#1878ff', '#12955f'][c.parts.length] ?? '#c34ed2',
    })
  }
  ;['3V3', 'GND1', esp ? 'IO21' : 'A4', esp ? 'IO22' : 'A5'].forEach((dest, i) => wire(pins[i], dest))
  if (name.startsWith('ADS')) wire(6, esp ? 'IO18' : 'D5')
  if (name.startsWith('PCA')) wire(5, 'GND2')
  const hex = (n: number) => '0x' + n.toString(16).padStart(2, '0')
  function send(bytes: number[]) {
    return [
      '  Wire.beginTransmission(address);',
      ...bytes.map((n) => '  Wire.write(' + hex(n) + ');'),
      '  if (Wire.endTransmission()) { Serial.println("No ACK"); delay(500); return; }',
    ].join('\n')
  }
  return {
    name: 'I2C · ' + name,
    circuit: c,
    code: `// ${transfer.tip}
#include <Wire.h>
const int address = ${hex(instruments[name].address)};
void setup(){
  Serial.begin(9600);
  Wire.begin();
${name.startsWith('ADS') ? '  analogWrite(' + (esp ? 18 : 5) + ', 128);' : ''}
}
void loop(){
${transfer.write.map(send).join('\n')}
  delay(${transfer.ms ?? 1});
${name.startsWith('SCD') ? send([0xec, 5]) : ''}
${
  transfer.count
    ? `  if (Wire.requestFrom(address, ${transfer.count}) == ${transfer.count}) {
    Serial.print("bytes");
    while (Wire.available()) {
      Serial.print(" ");
      Serial.print(Wire.read());
    }
    Serial.println();
  } else Serial.println("Short response");`
    : '  Serial.println("Frame sent");'
}
  delay(250);
}
`,
  }
}
export const instrumentExamples = (Object.keys(instruments) as (keyof typeof instruments)[]).map(
  (name) => [name + ' · Wire', (target: Target) => instrumentLab(name, target)] as const,
)
