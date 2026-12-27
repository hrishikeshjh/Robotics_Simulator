import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { machine } from '../src/avr.ts'
import { connectivity, evaluate, type Part } from '../src/circuit.ts'
import { d9 } from '../src/d9.ts'
import { measure, resistance } from '../src/meter.ts'
import { encodeProject, readProject } from '../src/project.ts'
import { createDevice } from '../src/hardware.ts'
import { Hardware, runModel } from '../src/compat.ts'
import { tidyWires } from '../src/routing.ts'

const parts = d9.circuit.parts
const wire = (a: string, b: string): Part => ({ ...parts[0], id: a + b, a, b })
test('tracing follows chained jumpers and every GND socket, but stops at loads, gaps and crossings', () => {
  const net = connectivity([...parts, wire('e10', 'j17'), wire('e14', 'j1')])
  for (const id of ['a10', 'b10', 'e10', 'j17', 'f17']) assert.equal(net(id), net('D9'))
  for (const id of ['f10', 'b14', 'c16', 'j1']) assert.notEqual(net(id), net('D9'))
  for (const id of ['GND0', 'GND1', 'GND2', 'e16']) assert.equal(net(id), net('c16'))
  assert.equal(net('SCL'), net('A5'))
})
test('live readings distinguish driven zero from floating contacts and weak pull-ups', () => {
  const result = evaluate(parts, { D9: 0 }, 'uno', { D4: 'Pull-up' })
  assert.equal(result.read('e10'), 0)
  assert.equal(result.read('d16'), 0)
  assert.equal(result.read('f10'), 'Floating')
  assert.ok(Number(result.read('D4')) > 4.99)
  assert.equal(evaluate(parts.slice(0, 3), { D9: 5 }).read('c16'), 'Floating')
  assert.match(evaluate(parts.slice(0, 3), { D9: 0 }).warning, /Missing return/)
})
test('probe warns for a reverse-biased LED, unsafe current, short and 5 V on ESP32 GPIO', () => {
  const reverse = parts.map((p) => (p.kind === 'led' ? { ...p, a: p.b, b: p.a } : p))
  assert.match(evaluate(reverse, { D9: 5 }).warning, /polarity/)
  const bypass = evaluate([...parts, wire('e10', 'e14')], { D9: 5 })
  assert.ok(bypass.unsafe.has('lamp'))
  assert.equal(bypass.currents.lamp, undefined)
  const short = evaluate([wire('GND2', '5V')], {})
  assert.equal(short.read('GND1'), 'Conflict')
  const esp = evaluate([wire('5V', 'IO19')], {}, 'esp32')
  assert.match(esp.warning, /IO19 exceeds 3.3 V/)
  assert.equal(esp.faults[0].pin, 'IO19')
})
test(
  'D9 tutorial firmware toggles at 500 ms and UART keeps running with ground disconnected',
  { timeout: 60000 },
  () => {
    const hex = execFileSync('bash', ['compile.sh'], { input: d9.code, encoding: 'utf8', timeout: 55000 })
    const uno = machine(hex)
    let serial = ''
    const edges: number[] = []
    let last = 0
    for (let i = 0; i < 54; i++) {
      const frame = uno.step(20)
      assert.equal(frame.modes.D9, 'Output')
      serial += frame.serial
      if (last !== frame.pins.D9) edges.push(frame.ms)
      last = frame.pins.D9
      const result = evaluate(parts, frame.pins)
      assert.equal(result.read('a10'), last)
      assert.ok(Math.abs(result.currents.lamp - (last ? 3000 / 342 : 0)) < 0.001)
      assert.ok(evaluate(parts.slice(0, 3), frame.pins).currents.lamp < 0.001)
    }
    assert.equal(edges.length, 3)
    assert.ok(edges.every((t, i) => Math.abs(t - 500 * i) < 21))
    assert.deepEqual(serial.trim().split(/\s+/), ['ON', 'OFF', 'ON'])
  },
)

test('project v1 and unversioned D9 projects reopen with identical routes and code', () => {
  const routed = structuredClone(d9)
  const link: Part = { ...routed.circuit.parts[0], bend: [-9, 12] }
  const project = { ...routed, circuit: { ...routed.circuit, parts: [link, ...parts.slice(1)] } }
  for (const saved of [encodeProject(project), JSON.stringify(project)])
    assert.deepEqual(readProject(saved), project)
  assert.throws(() => readProject(JSON.stringify({ ...project, version: 2 })))
  assert.throws(() =>
    readProject(JSON.stringify({ ...project, circuit: { ...project.circuit, parts: [link, link] } })),
  )
})
test('passive resistance isolates diodes and handles opens, shorts, series and parallel networks', () => {
  const resistor = (a: string, b: string, ohms: number): Part => ({ ...wire(a, b), kind: 'resistor', ohms })
  const circuit = {
    ...d9.circuit,
    parts: [resistor('a1', 'a2', 100), resistor('b1', 'b2', 100), resistor('c2', 'c3', 330)],
  }
  assert.equal(resistance(circuit, 'd1', 'e1'), 0)
  assert.equal(resistance(circuit, 'd1', 'j1'), 'Open circuit')
  assert.ok(Math.abs(Number(resistance(circuit, 'd1', 'd3')) - 380) < 0.001)
  assert.equal(resistance(d9.circuit, 'b10', 'b14'), 'Isolate the LED')
})
test('ESP32 API firmware reads GPIO19 and drives the GPIO18 LED and UART on a button press', async () => {
  const button = createDevice('Pushbutton', 'esp32', new Set(), 0)
  button.pins = [19]
  const circuit = {
    ...d9.circuit,
    devices: [button],
    target: 'esp32' as const,
    parts: [wire('IO18', 'a10'), ...parts.slice(1)],
  }
  const hw = new Hardware('esp32', [button])
  const binary = execFileSync('bash', ['simulator/simulate.sh', 'ESP32'], {
    encoding: 'utf8',
    input: `
void setup() { pinMode(18,OUTPUT); pinMode(19,INPUT_PULLUP); Serial.begin(9600); }
void loop() {
  bool on = digitalRead(19) == LOW;
  digitalWrite(18, on);
  Serial.println(on ? "ON" : "OFF");
  delay(20);
}`,
  })
  const done = new Error('Captured three samples')
  const values: string[] = []
  await assert.rejects(
    runModel(
      binary,
      hw,
      () => false,
      (payload) => {
        const frame = payload as { serial: string; ms: number }
        values.push(frame.serial.trim())
        const meter = measure(circuit, hw)
        const pressed = values.length === 2
        assert.equal(meter.describe('IO18').mode, 'Output')
        assert.equal(meter.describe('a10').value, pressed ? 3.3 : 0)
        assert.equal(meter.describe('IO19').value, pressed ? 0 : 3.3)
        assert.ok(Math.abs(meter.currents.lamp - (pressed ? 1300 / 342 : 0)) < 0.001)
        if (values.length === 3) throw done
        button.pressed = values.length === 1
      },
    ),
    (e) => e === done,
  )
  assert.deepEqual(values, ['OFF', 'ON', 'OFF'])
})

test('automatic wire routing separates overlapping paths without moving plugs or existing bends', () => {
  const manual: Part = { ...wire('a1', 'a17'), bend: [0, 1.5] }
  const circuit = { layout: d9.circuit.layout, parts: [wire('b1', 'b17'), manual] }
  const next = tidyWires(circuit)
  assert.equal(next.parts[1], manual)
  assert.ok(next.parts[0].bend)
  assert.deepEqual(next.parts[0], { ...circuit.parts[0], bend: next.parts[0].bend })
  assert.equal(circuit.parts[0].bend, undefined)
  assert.equal(tidyWires(next), next)
})

test('editing both delays to 100 ms gives five D9 cycles per simulated second', () => {
  const hex = execFileSync('bash', ['compile.sh'], {
    input: d9.code.replaceAll('delay(500)', 'delay(100)'),
    encoding: 'utf8',
    timeout: 55000,
  })
  const uno = machine(hex)
  const higherResistance = parts.map((part) => (part.kind === 'resistor' ? { ...part, ohms: 1000 } : part))
  let serial = ''
  for (let i = 0; i < 50; i++) {
    const frame = uno.step(20)
    serial += frame.serial
    const ma = evaluate(higherResistance, frame.pins).currents.lamp
    assert.ok(Math.abs(ma - (frame.pins.D9 ? 3000 / 1012 : 0)) < 0.001)
  }
  assert.deepEqual(serial.trim().split(/\s+/), Array(5).fill(['ON', 'OFF']).flat())
})
