import { createBlock } from './blocks.ts'
import type { Target } from './hardware.ts'
import type { Circuit } from './circuit.ts'
import type { Project } from './project.ts'

export function regulatorLab(target: Target): Project {
  const c: Circuit = { target, layout: { uno: [-45, 0], bread: [28, 15] }, blocks: [], parts: [] }
  const esp = target === 'esp32'
  for (const [i, name] of [
    '9V Battery',
    '7805 Voltage Regulator (5 V)',
    'AMS1117 3.3V Regulator Module',
  ].entries()) {
    c.blocks!.push({ ...createBlock(c, { name }), x: 10 + i * 38, z: -32 })
  }
  const jumpers = [
    ['U1:1', 'U2:1'],
    ['U2:3', 'U3:1'],
    ['U3:3', 'e14'],
    ['GND1', 'a3'],
    ['U1:2', 'b3'],
    ['U2:2', 'c3'],
    ['U3:2', 'd3'],
    [esp ? 'IO34' : 'A0', 'a9'],
  ]
  jumpers.forEach(([a, b], i) =>
    c.parts.push({
      kind: 'wire',
      id: 'power' + i,
      a,
      b,
      color: i < 3 ? '#e33836' : i === 7 ? '#8957e5' : '#242226',
      ohms: 0,
    }),
  )
  c.parts.push(
    { id: 'top', kind: 'resistor', ohms: 10000, a: 'c14', b: 'c9', color: '' },
    { id: 'bottom', kind: 'resistor', ohms: 10000, a: 'e9', b: 'e3', color: '' },
  )
  return {
    name: 'Regulated power',
    circuit: c,
    code: `// U1 feeds a 5 V stage, then a 3.3 V stage.
// Equal 10k resistors halve the output before the ADC.
void setup() {
  Serial.begin(9600);
}
void loop() {
  int raw = analogRead(${esp ? '34' : 'A0'});
  float output = 2.0 * raw * ${esp ? '3.3 / 4095' : '5.0 / 1023'};
  Serial.print("output_V:");
  Serial.println(output, 2);
  delay(250);
}
`,
  }
}
