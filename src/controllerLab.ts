import { createBlock, terminal } from './blocks.ts'
import { controllers, mappedPin, type Controller } from './controllers.ts'
import { start, type Circuit } from './circuit.ts'
import type { Project } from './project.ts'
import type { Target } from './hardware.ts'
export function controllerLab(key: Controller, target: Target): Project {
  const spec = controllers[key]
  const c: Circuit = { target, layout: { uno: [-50, -42], bread: [22, 48] }, parts: [], blocks: [] }
  const b = createBlock(c, { name: spec.name })
  c.blocks!.push({ ...b, x: 0, z: 0 })
  c.controller = b.id
  const dial = createBlock(c, { name: 'Grove - Rotary Angle Sensor' })
  c.blocks!.push({ ...dial, x: 48, z: -38 })
  c.parts = start.parts.map((p) =>
    p.id === 'red'
      ? { ...p, a: mappedPin(b, key, spec.led) }
      : p.id === 'black'
        ? { ...p, a: terminal(b, b.pins.indexOf('GND')) }
        : { ...p },
  )
  c.parts.push({
    id: 'adc',
    a: terminal(dial, 0),
    b: mappedPin(b, key, spec.adc, true),
    kind: 'wire',
    color: '#1460ee',
    ohms: 0,
  })
  return {
    name: spec.name + ' · ADC blink',
    circuit: c,
    code: `// U1 runs this sketch. The U2 dial controls the blink interval.
const int ledPin = ${spec.led};
void setup() {
  Serial.begin(9600);
  pinMode(ledPin, OUTPUT);
}
void loop() {
  int raw = analogRead(A0);
  int interval = map(raw, 0, 1023, 80, 850);
  Serial.print("adc:");
  Serial.print(raw);
  Serial.print(" interval_ms:");
  Serial.println(interval);
  digitalWrite(ledPin, HIGH);
  delay(interval);
  digitalWrite(ledPin, LOW);
  delay(interval);
}
`,
  }
}
