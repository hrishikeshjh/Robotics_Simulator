import { createBlock } from './blocks.ts'
import { gpio, type Target } from './hardware.ts'
import type { Circuit } from './circuit.ts'
import type { Project } from './project.ts'
export function digitLab(target: Target): Project {
  const c: Circuit = { target, layout: { uno: [-53, 0], bread: [15, 0] }, blocks: [], parts: [] }
  c.blocks!.push({ ...createBlock(c, { name: 'Seven Segment Display' }), x: 65, z: 0 })
  const pins = target === 'uno' ? [2, 3, 4, 5, 6, 7, 8] : [13, 14, 16, 17, 18, 19, 21]
  const wire = (a: string, b: string, color: string) =>
    c.parts.push({ id: 'lead' + c.parts.length, kind: 'wire', a, b, color, ohms: 0 })
  pins.forEach((n, i) => {
    const row = 2 + i * 2
    const color = ['#1460ec', '#16a061', '#efac15', '#ab57e1', '#e33836', '#18769e', '#ff8225'][i]
    wire(gpio(n, target), 'a' + row, color)
    c.parts.push({ kind: 'resistor', a: 'd' + row, b: 'g' + row, id: 'res' + i, ohms: 330, color: '' })
    wire('j' + row, 'U1:' + (i + 1), color)
  })
  wire('GND1', 'U1:9', '#242226')
  return {
    name: 'Seven-segment counter',
    circuit: c,
    code: `// Inspect U1 from Add parts → On bench to watch the count.
// Each bit drives one segment, A (bit 0) through G (bit 6).
const int pins[] = {${pins.join(', ')}};
const byte masks[] = {0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f};
int digit = 0;
void setup() {
  Serial.begin(9600);
  for(int i=0;i<7;i++) pinMode(pins[i],OUTPUT);
}
void loop() {
  for(int i=0;i<7;i++) digitalWrite(pins[i],(masks[digit] >> i) & 1);
  Serial.print("digit:");
  Serial.println(digit);
  digit = (digit + 1) % 10;
  delay(700);
}
`,
  }
}
