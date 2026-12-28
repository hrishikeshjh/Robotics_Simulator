import { createBlock } from './blocks.ts'
import type { Target } from './hardware.ts'
import type { Circuit } from './circuit.ts'
import type { Project } from './project.ts'
export function driverLab(target: Target): Project {
  const esp = target === 'esp32',
    step = esp ? 18 : 3,
    dir = esp ? 19 : 4,
    en = esp ? 23 : 5
  const c: Circuit = { target, layout: { uno: [-44, -8], bread: [-32, 43] }, parts: [], blocks: [] }
  for (const [i, name] of [
    '12V DC Power Supply',
    'A4988 Stepper Motor Driver Carrier',
    'Bipolar Stepper Motor (NEMA 17)',
  ].entries()) {
    c.blocks!.push({ ...createBlock(c, { name }), x: [16, 19, 66][i], z: [40, -14, -8][i] })
  }
  const wires = [
    ['U1:1', 'U2:1'],
    ['U1:2', 'c9'],
    ['GND1', 'a9'],
    ['U2:2', 'e9'],
    [esp ? '3V3' : '5V', 'U2:3'],
    [(esp ? 'IO' : 'D') + step, 'U2:5'],
    [(esp ? 'IO' : 'D') + dir, 'U2:6'],
    [(esp ? 'IO' : 'D') + en, 'U2:4'],
    ['U2:9', 'U3:1'],
    ['U2:10', 'U3:2'],
    ['U2:11', 'U3:3'],
    ['U2:12', 'U3:4'],
  ]
  c.parts = wires.map(([a, b], i) => ({
    kind: 'wire',
    id: 'w' + i,
    a,
    b,
    ohms: 0,
    color:
      i === 0 || i === 4
        ? '#ec2722'
        : i < 4
          ? '#242226'
          : ['#217aff', '#16a061', '#efac15', '#994dd4'][i % 4],
  }))
  return {
    name: 'Stepper lab',
    circuit: c,
    code: `const int stepPin = ${step}, dirPin = ${dir}, enablePin = ${en};
bool clockwise = true;

void setup() {
  Serial.begin(9600);
  pinMode(stepPin, OUTPUT);
  pinMode(dirPin, OUTPUT);
  pinMode(enablePin, OUTPUT);
  digitalWrite(enablePin, LOW);
}

void loop() {
  digitalWrite(dirPin, clockwise);
  for (int i = 0; i < 50; i++) {
    digitalWrite(stepPin, HIGH);
    delayMicroseconds(10);
    digitalWrite(stepPin, LOW);
    delay(15);
  }
  Serial.println(clockwise ? "Quarter turn" : "Home");
  clockwise = !clockwise;
  delay(500);
}
`,
  }
}
