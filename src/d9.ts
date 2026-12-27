import { start, type Circuit } from './circuit.ts'

export const d9 = {
  name: 'D9 LED lab',
  lab: 'd9' as const,
  code: `const int led = 9;

void setup() {
  pinMode(led, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(led, HIGH);
  Serial.println("ON");
  delay(500);
  digitalWrite(led, LOW);
  Serial.println("OFF");
  delay(500);
}
`,
  circuit: {
    layout: start.layout,
    parts: [
      { id: 'signal', kind: 'wire', a: 'D9', b: 'a10', color: '#ec2722', ohms: 0 },
      { id: 'limit', kind: 'resistor', a: 'b10', b: 'b14', color: '', ohms: 330 },
      { id: 'lamp', kind: 'led', a: 'c14', b: 'c16', color: '#ff2414', ohms: 0 },
      { id: 'return', kind: 'wire', a: 'a16', b: 'GND1', color: '#242226', ohms: 0 },
    ],
  } satisfies Circuit,
}

export const labSteps = [
  'Connect D9 to a10. The sketch switches this pin every 500 ms.',
  'Bridge b10 and b14 with 330 Ω to limit LED current.',
  'Place the anode (+) at c14 and the cathode (−) at c16.',
  'Connect a16 to GND to complete the circuit.',
]
