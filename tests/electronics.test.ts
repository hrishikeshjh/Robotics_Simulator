import test from 'node:test'
import assert from 'node:assert/strict'
import { createBlock, type Block } from '../src/blocks.ts'
import { solveBench } from '../src/blockSignals.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { readProject, encodeProject } from '../src/project.ts'
function circuit(name: string, links: Record<number, string> = {}): Circuit {
  const b = createBlock(start, { name })
  const parts = Object.entries(links).map(([k, v]) => ({
    a: 'U1:' + k,
    b: v,
    id: 'w' + k,
    kind: 'wire' as const,
    color: '#ec2722',
    ohms: 0,
  }))
  return { ...start, parts, blocks: [b] }
}
test('comparator DO changes independently of AO and saved thresholds are bounded', () => {
  const c = circuit('Flame Sensor'),
    b = c.blocks![0]
  b.setting = 60
  assert.equal(solveBench(c, {}).read('U1:4'), 0)
  b.setting = 45
  assert.equal(solveBench(c, {}).read('U1:4'), 5)
  assert.equal(solveBench(c, {}).read('U1:1'), 2.5)
  b.setting = 101
  assert.throws(() => readProject(encodeProject({ name: 'sensor', code: '', circuit: c })))
})

for (const name of ['Force Sensor', 'Rain Sensor Plate (YL-83 / FC-37)'])
  test(name + ' follows divider loading', () => {
    const c = circuit(name, { 1: '5V', 2: 'a1' })
    c.parts.push({ id: 'fixed', a: 'b1', b: 'GND1', ohms: 10000, kind: 'resistor', color: '' })
    assert.ok(Math.abs(Number(solveBench(c, {}).read('c1')) - 2.5) < 0.001)
    c.blocks![0].setting = 40000
    assert.ok(Math.abs(Number(solveBench(c, {}).read('c1')) - 1) < 0.001)
  })

test('solar illumination scales the ideal open circuit voltage', () => {
  const c = circuit('Solar Panel')
  for (const pct of [100, 30, 0]) {
    c.blocks![0].setting = pct
    assert.equal(solveBench(c, {}).read('U1:1'), (5 * pct) / 100)
  }
})

for (const name of [
  'LM2596 Buck Converter',
  'Mini-360 Buck Converter',
  'MP1584 Buck Converter',
  'XL4015 Buck Converter',
  'LM317 Adjustable Regulator Module',
  'MT3608 Boost Converter',
  'XL6009 Boost Converter',
  'Voltage Regulator',
])
  test(name + ' enforces conversion direction', () => {
    const c = circuit(name, { 1: '5V', 2: 'GND1' })
    const boost = name.includes('Boost')
    const b = c.blocks![0]
    b.setting = boost ? 9 : 3.3
    assert.equal(solveBench(c, {}).read('U1:3'), b.setting)
    if (b.pins.length === 4) assert.equal(solveBench(c, {}).read('U1:4'), 0)
    b.setting = boost ? 3 : 9
    assert.equal(solveBench(c, {}).read('U1:3'), 'Floating')
  })

test('a transistor switches a pull-up and releases on floating input', () => {
  for (const name of ['MOSFET', 'BC547 Transistor', 'ULN2003 motor driver']) {
    const [control, ground, out] =
      name === 'MOSFET' ? [1, 3, 2] : name === 'BC547 Transistor' ? [2, 1, 3] : [3, 1, 10]
    const c = circuit(name, { [control]: 'D7', [ground]: 'GND1', [out]: 'a1' })
    c.parts.push({ kind: 'resistor', id: 'load', a: 'b1', b: '5V', ohms: 1000, color: '' })
    assert.equal(solveBench(c, { D7: 5 }).read('b1'), 0)
    assert.ok(Number(solveBench(c, {}).read('b1')) > 4.99)
  }
})

test('rectifier conducts only in the forward direction without LED polarity errors', () => {
  const c = circuit('Rectifier Diode', { 1: 'D7', 2: 'a1' })
  c.parts.push({ kind: 'resistor', id: 'test', a: 'c1', b: 'D8', ohms: 1000, color: '' })
  const forward = solveBench(c, { D7: 5, D8: 0 }),
    reverse = solveBench(c, { D7: 0, D8: 5 })
  assert.ok(Math.abs(forward.currents.test - 4.25) < 0.01)
  assert.equal(reverse.currents.test, 0)
  assert.equal(reverse.faults.length, 0)
})

import { bridges } from '../src/extraOutputs.ts'
test('PWM drive, open inputs and direction use the actual motor terminal pairs', () => {
  for (const name of bridges.slice(0, 3)) {
    const c = circuit(name, { 1: '5V', 2: 'GND1', 3: 'D5', 4: 'D6' })
    const pin = name.includes('MDD') ? 'U1:7' : 'U1:5'
    assert.equal(solveBench(c, { D5: 2.5, D6: 0 }, { D5: 'PWM' }).read(pin), 2.5)
    assert.equal(solveBench(c, { D5: 5 }).read(pin), 'Floating')
    assert.equal(solveBench(c, { D5: 0, D6: 5 }).read(pin), 0)
  }
})

test('BTS and VNH with a disabled bridge release their load', () => {
  for (const n of [3, 4]) {
    const c = circuit(bridges[n], {
      1: '3V3',
      2: 'GND1',
      3: 'D2',
      4: 'D3',
      5: 'D4',
      6: 'D5',
      9: '5V',
      10: 'GND2',
    })
    if (n === 4) c.parts.splice(6)
    const input = { D2: 3.3, D3: 0, D4: 5, D5: 0 }
    const out = n === 3 ? 'U1:11' : 'U1:8'
    assert.equal(solveBench(c, input).read(out), 'Floating')
    input.D5 = 5
    assert.equal(solveBench(c, input).read(out), n === 3 ? 5 : 3.3)
  }
})

import { controllers, mappedPin } from '../src/controllers.ts'
test('motor duty uses the selected module logic rail even when the host board differs', () => {
  for (const key of ['pico', 'nano'] as const) {
    const c = circuit(bridges[0], { 1: '5V', 2: 'GND1' })
    c.target = key === 'pico' ? 'uno' : 'esp32'
    const b = createBlock(c, { name: controllers[key].name })
    c.controller = b.id
    c.blocks!.push(b)
    const a = mappedPin(b, key, 5),
      d = mappedPin(b, key, 6)
    c.parts.push({ ...c.parts[0], id: 'in1', a: 'U1:3', b: a }, { ...c.parts[0], id: 'in2', a: 'U1:4', b: d })
    const m = solveBench(c, { [a]: controllers[key].rail / 2, [d]: 0 }, { [a]: 'PWM' })
    assert.equal(m.read('U1:5'), 2.5)
  }
})
