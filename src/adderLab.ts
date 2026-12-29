import { componentName, referenceComponents } from './components.ts'
import { createBlock } from './blocks.ts'
import { gpio, type Target } from './hardware.ts'
import type { Circuit } from './circuit.ts'
export function adderLab(target: Target) {
  const c: Circuit = { target, layout: { uno: [-45, 0], bread: [35, 26] }, blocks: [], parts: [] }
  const component = referenceComponents.find((c) => c.model === 'full-adder')!
  c.blocks!.push({ ...createBlock(c, { component, name: componentName(component) }), x: 20, z: -31 })
  const io = target === 'uno' ? [2, 3, 4, 5, 6] : [18, 19, 21, 22, 23]
  c.parts = [target === 'uno' ? '5V' : '3V3', 'GND1', ...io.map((n) => gpio(n, target))].map((b, i) => ({
    a: 'U1:' + (i + 1),
    b,
    id: 'lead' + i,
    kind: 'wire',
    ohms: 0,
    color: ['#e33836', '#252629', '#1460ec', '#16a061', '#b768d1', '#fb932d', '#18769e'][i],
  }))
  const [a, b, d, sum, carry] = io
  return {
    name: 'Full adder',
    circuit: c,
    code: `const int a = ${a}, b = ${b}, cin = ${d}, sumPin = ${sum}, carryPin = ${carry};
void setup() {
  Serial.begin(9600);
  pinMode(a, OUTPUT);
  pinMode(b, OUTPUT);
  pinMode(cin, OUTPUT);
  pinMode(sumPin, INPUT);
  pinMode(carryPin, INPUT);
}
void loop() {
  for (int i=0; i<8; i++) {
    digitalWrite(a, i & 1);
    digitalWrite(b, (i >> 1) & 1);
    digitalWrite(cin, i >> 2);
    delay(10);
    int actual = digitalRead(sumPin) + 2 * digitalRead(carryPin);
    int expected = (i & 1) + ((i >> 1) & 1) + (i >> 2);
    Serial.print("row:");
    Serial.print(i);
    Serial.print(" total:");
    Serial.print(actual);
    Serial.println(actual == expected ? " PASS" : " FAIL");
    delay(240);
  }
}
`,
  }
}
