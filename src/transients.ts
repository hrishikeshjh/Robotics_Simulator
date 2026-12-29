import { defaultModel, parameter } from './electronics.ts'
import { solveBench } from './blockSignals.ts'
import { terminal } from './blocks.ts'
import type { Circuit, PinModes } from './circuit.ts'
import type { Target } from './hardware.ts'
import type { Project } from './project.ts'
import { createBlock } from './blocks.ts'

// Solve a grounded capacitor with independent resistive paths to fixed sources.
// Remove the previous capacitor voltage before finding the Thevenin equivalent.
export function charge(c: Circuit, pins: Record<string, number>, modes: PinModes, us: number) {
  const caps = c.blocks?.filter((b) => b.name === 'Capacitor' && defaultModel(b))
  if (!caps?.length) return false
  const before = { ...pins }
  for (const b of caps) delete pins[terminal(b, 0)]
  const m = solveBench(c, pins, modes)
  for (const b of caps) {
    const plus = terminal(b, 0),
      node = m.net(plus)
    if (m.net(terminal(b, 1)) !== m.net('GND') || m.read(terminal(b, 1)) !== 0) continue
    if (['5V', '3V3', 'IOREF', 'GND', ...Object.keys(pins)].some((p) => m.net(p) === node)) continue
    const sources = c.parts.filter((p) => p.kind !== 'wire' && (m.net(p.a) === node || m.net(p.b) === node))
    const prev = before[plus] ?? 0
    if (!sources.length) {
      pins[plus] = prev
      continue
    }
    let g = 0
    for (const r of sources) {
      const contact = m.net(r.a) === node ? r.b : r.a
      if (
        r.kind !== 'resistor' ||
        !['5V', '3V3', 'IOREF', 'GND', ...Object.keys(pins)].some((p) => m.net(p) === m.net(contact))
      ) {
        g = 0
        break
      }
      g += 1 / r.ohms
    }
    const end = m.read(plus)
    if (g && typeof end === 'number') pins[plus] = end + (prev - end) * Math.exp((-us * g) / parameter(b))
  }
  return true
}

// Series RL experiment with a bounded suppression voltage after switch-off.
export function winding(current: number, volts: number, clamp: number, us: number) {
  const r = 12,
    l = 0.12
  const forcing = volts > 0 ? volts : -clamp
  const next = Math.max(0, forcing / r + (current - forcing / r) * Math.exp((-us * 1e-6 * r) / l))
  return { current: next, voltage: volts > 0 ? volts : next > 0 ? -clamp : 0 }
}
export function rcLab(target: Target): Project {
  const c: Circuit = { target, layout: { uno: [-47, 0], bread: [20, 4] }, parts: [], blocks: [] }
  c.blocks!.push({ ...createBlock(c, { name: 'Capacitor' }), x: 52, z: -22 })
  const esp = target === 'esp32'
  c.parts = [
    [esp ? 'IO18' : 'D8', 'a4'],
    ['c4', 'c10'],
    ['a10', 'U1:1'],
    ['e10', esp ? 'IO34' : 'A0'],
    ['U1:2', 'GND1'],
  ].map(([a, b], i) => ({
    kind: i === 1 ? 'resistor' : 'wire',
    ohms: i === 1 ? 10000 : 0,
    id: 'lead' + i,
    a,
    b,
    color: i === 4 ? '#202334' : '#246afa',
  }))
  return {
    name: 'RC charge and discharge',
    circuit: c,
    code: `// R = 10 kΩ, C = 10 µF. One time constant is 100 ms.
const int source = ${esp ? 18 : 8};
void setup() {
  Serial.begin(9600);
  pinMode(source, OUTPUT);
}
void loop(){
  for(int phase=0;phase<2;phase++){
    digitalWrite(source,phase==0?HIGH:LOW);
    for(int i=0;i<50;i++){
      delay(10);
      Serial.print("tap_V:");
      Serial.println(analogRead(${esp ? '34' : 'A0'})*${esp ? '3.3/4095' : '5.0/1023'},3);
    }
  }
}
`,
  }
}
