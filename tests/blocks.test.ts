import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { start, type Circuit } from '../src/circuit.ts'
import { benchModel, fromPath } from '../src/inventory.ts'
import { blockInputs, solveBench } from '../src/blockSignals.ts'
import { createBlock, removeBlock, validBlocks, terminal, socketMap, breadStrip } from '../src/blocks.ts'
import { profiles } from '../src/profiles.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { connect } from '../src/wires.ts'
import { sketch } from '../src/hardware.ts'
import { Hardware } from '../src/compat.ts'
import { tidyWires } from '../src/routing.ts'

function bench(...names: string[]) {
  const c: Circuit = { ...start, parts: [], blocks: [] }
  for (const name of names) {
    assert.ok(profiles.has(name), name)
    c.blocks!.push(createBlock(c, { name }))
  }
  return c
}
function wire(c: Circuit, a: string, b: string) {
  const next = connect(c, { kind: 'new', from: a, color: '#2477ff' }, b)
  assert.notEqual(next, c, a + ' → ' + b)
  return next
}
function roundTrip(c: Circuit) {
  return readProject(encodeProject({ name: 'Test', code: '', circuit: c })).circuit
}

test('all 243 picker entries have a placement path, terminal coordinates and a valid save format', () => {
  const names = readFileSync(new URL('../src/parts-inventory.txt', import.meta.url), 'utf8')
    .trim()
    .split('\n')
  assert.equal(profiles.size, 205)
  for (const name of names) {
    if (benchModel({ name }) || name === 'Resistor' || /^LED Two Pin \((Red|Blue|Green|Yellow)\)$/.test(name))
      continue
    const c = bench(name),
      b = c.blocks![0]
    assert.ok(b.pins.length || name === 'Comment')
    const sockets = socketMap(c.blocks)
    assert.equal(new Set(Object.values(sockets).map((v) => v.join(','))).size, b.pins.length)
    assert.deepEqual(roundTrip(c), c)
    if (b.pins.length) assert.equal(wire(c, terminal(b, 0), 'D8').parts.length, 1)
  }
})
test('custom terminal count, user-defined drives and wires round trip for each source identifier', () => {
  const paths = readFileSync(new URL('../src/component-paths.txt', import.meta.url), 'utf8')
    .trim()
    .split('\n')
  for (const path of paths) {
    const b = createBlock(start, fromPath(path))
    assert.equal(b.path, path)
    assert.ok(validBlocks([b]))
  }
  const block = createBlock(start, fromPath(paths[0]))
  block.pins = ['VCC', 'GND', 'SIG', 'SDA', 'SCL']
  block.drive = [null, null, 2.5, null, null]
  const c = wire({ ...start, blocks: [block] }, terminal(block, 2), 'A0')
  const restored = roundTrip(c)
  assert.equal(new Hardware('uno', [], restored).sense(1, 14, 0), 512)
  assert.equal(removeBlock(c, block.id).parts.length, start.parts.length)
  assert.throws(() => roundTrip({ ...c, blocks: [{ ...block, drive: [] }] }))
  assert.throws(() => roundTrip({ ...c, blocks: [{ ...block, pins: ['a'], drive: [null] }] }))
})
test('additional breadboards support component leads and separate opposite strips', () => {
  const c = bench('Full Breadboard')
  const b = c.blocks![0]
  assert.equal(breadStrip('U1:1', c.blocks).length, 5)
  assert.deepEqual(breadStrip('U1:0', c.blocks), [])
  c.parts = [{ ...start.parts[2], a: terminal(b, 0), b: terminal(b, 5) }]
  const built = roundTrip(tidyWires(wire(wire(c, 'U1:5', '5V'), 'U1:10', 'GND1')))
  const result = solveBench(built, {})
  assert.equal(result.read('U1:2'), 5)
  assert.equal(result.read('U1:6'), 0)
  assert.ok(Math.abs(result.currents.r1 - 5000 / 330) < 0.001)
  assert.equal(result.read('U1:11'), 'Floating')
})
test('generated sensor inputs and live custom voltages reach both controller runtimes', () => {
  for (const target of ['uno', 'esp32'] as const) {
    const c = bench('PIR Motion Sensor', 'Capacitive Soil Moisture')
    c.target = target
    const esp = target === 'esp32'
    const ready = wire(wire(c, 'U1:1', esp ? 'IO18' : 'D8'), 'U2:1', esp ? 'IO34' : 'A0')
    const hw = new Hardware(target, [], ready)
    const code = sketch(target, [], false, blockInputs(ready))
    assert.match(code, /digitalRead\(/)
    assert.match(code, /analogRead\(/)
    assert.equal(hw.sense(2, esp ? 18 : 8, 0), 0)
    assert.equal(hw.sense(1, esp ? 34 : 14, 0), esp ? 2048 : 512)
    ready.blocks![0].state = 1
    ready.blocks![1].state = 100
    hw.setCircuit(ready)
    assert.equal(hw.sense(2, esp ? 18 : 8, 0), 1)
    assert.equal(hw.sense(1, esp ? 34 : 14, 0), esp ? 4095 : 1023)
  }
})
test('L298N sketch reverses a wired motor and disconnecting motor power floats the outputs', () => {
  let c = bench('5V DC Power Supply', 'L298N Motor Driver', 'DC Gear Motor (3-6V)')
  for (const [a, b] of [
    ['U1:1', 'U2:1'],
    ['U1:2', 'U2:2'],
    ['D8', 'U2:3'],
    ['D9', 'U2:4'],
    ['D10', 'U2:5'],
    ['U2:6', 'U3:1'],
    ['U2:7', 'U3:2'],
  ])
    c = wire(c, a, b)
  const hw = new Hardware('uno', [], c)
  const source = sketch('uno', [], false, blockInputs(c))
  const binary = execFileSync('bash', ['simulator/simulate.sh', 'UNO'], { input: source, encoding: 'utf8' })
  const module = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
  const env = {
    drive: hw.drive,
    sense: hw.sense,
    message: () => {},
    number: () => {},
    wait_us: (dt: number) => hw.advance(dt),
    clock_us: () => hw.us,
  }
  const ex = new WebAssembly.Instance(module, { env }).exports as Record<string, () => void>
  ex.flux_setup()
  ex.flux_loop()
  const voltage = () => {
    const solved = solveBench(c, hw.pins, hw.modes)
    return [solved.read('U3:1'), solved.read('U3:2')]
  }
  assert.deepEqual(voltage(), [0, 5])
  hw.us = 1000000
  ex.flux_loop()
  assert.deepEqual(voltage(), [5, 0])
  c = removeBlock(c, 'U1')
  assert.deepEqual(voltage(), ['Floating', 'Floating'])
})
test('keypad and relay contacts switch independently, and input-only ESP32 pins stay inputs', () => {
  let c = bench('4x4 Keypad', '1 Channel 5V Relay Module', 'Traffic Light Module')
  c.target = 'esp32'
  c = wire(wire(wire(c, 'U1:3', 'GND1'), 'U2:3', 'IO18'), 'U3:1', 'IO34')
  assert.equal(solveBench(c, {}).read('U1:6'), 'Floating')
  c.blocks![0].state = 10
  const solved = solveBench(c, { IO18: 3.3 })
  assert.equal(solved.read('U1:6'), 0)
  assert.equal(solved.net('U2:4'), solved.net('U2:5'))
  assert.notEqual(solved.net('U2:4'), solved.net('U2:6'))
  const source = sketch('esp32', [], false, blockInputs(c))
  assert.match(source, /pinMode\(18, OUTPUT\)/)
  assert.match(source, /pinMode\(34, INPUT\)/)
})

test('compact dual bridges honor PWM, independent directions, common return and I/O overrides', () => {
  for (const name of ['DRV8833 Motor Driver', 'L9110S Dual Motor Driver (HG7881)', 'MX1508 Motor Driver']) {
    let c = bench(name)
    for (const [i, id] of ['5V', 'GND1', 'D5', 'D6', 'D7', 'D8'].entries()) c = wire(c, id, 'U1:' + (i + 1))
    c = roundTrip(c)
    const read = (c: Circuit) => {
      const solved = solveBench(c, { D5: 2.5, D6: 0, D7: 0, D8: 5 }, { D5: 'PWM' })
      return [7, 8, 9, 10].map((i) => solved.read('U1:' + i))
    }
    assert.deepEqual(read(c), [2.5, 0, 0, 5])
    assert.deepEqual(
      blockInputs(c)
        .sort((a, b) => a.pin - b.pin)
        .map((i) => i.pattern),
      ['toggle', 'reverse', 'toggle', 'reverse'],
    )
    assert.equal(read({ ...c, parts: c.parts.filter((p) => p.b !== 'U1:2') })[0], 'Floating')
    c.blocks![0].drive[6] = 3
    assert.deepEqual(read(c), [3, 'Floating', 'Floating', 'Floating'])
    c.blocks![0].drive[6] = null
    c.blocks![0].pins[6] = 'CUSTOM'
    assert.equal(read(c)[0], 'Floating')
  }
})
