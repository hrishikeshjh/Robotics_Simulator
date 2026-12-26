import test from 'node:test'
import assert from 'node:assert/strict'
import { start, type Circuit, type Part } from '../src/circuit.ts'
import { createDevice } from '../src/hardware.ts'
import { attached, connect, connectionError, strip, type Connection } from '../src/wires.ts'

test('a jumper replug is a single immutable change and preserves the route and color', () => {
  const wire: Part = { ...start.parts[1], bend: [-4, 5] }
  const c: Circuit = { ...start, parts: [wire, ...start.parts.slice(2)] }
  const move: Connection = { kind: 'end', wire, side: 'a' }
  const next = connect(c, move, 'D2')
  assert.deepEqual(next.parts[0], { ...wire, a: 'D2' })
  assert.equal(next.parts.length, c.parts.length)
  assert.equal(c.parts[0].a, 'A2')
  assert.equal(attached(next).has('A2'), false)
  for (const target of ['A2', 'f13', 'h4', 'IO18', '', 'bad']) assert.equal(connect(c, move, target), c)
})
test('free sockets accept new jumpers while occupied and identical sockets reject them', () => {
  const edit: Connection = { kind: 'new', from: 'b3', color: '#217aff' }
  for (const target of ['b3', 'A2', 'f4', 'h4', 'i12']) assert.equal(connect(start, edit, target), start)
  assert.equal(connect(start, { ...edit, from: 'IO23' }, 'b8'), start)
  const next = connect(start, edit, 'b8')
  assert.equal(next.parts.at(-1)?.color, edit.color)
  assert.equal(next.parts.at(-1)?.b, 'b8')
  assert.equal(connect(next, edit, 'b10'), next)
  assert.equal(connect({ ...start, parts: Array(100).fill(start.parts[0]) }, edit, 'b8').parts.length, 100)
})
test('the highlighted strip stops at the center gap and controller pins stay independent', () => {
  assert.deepEqual(strip('e12'), ['a12', 'b12', 'c12', 'd12', 'e12'])
  assert.deepEqual(strip('f12'), ['f12', 'g12', 'h12', 'i12', 'j12'])
  assert.deepEqual(strip('A2'), ['A2'])
})
test('replugging a module reserves its new pin and checks GPIO capabilities and collisions', () => {
  const device = createDevice('Joystick', 'esp32', new Set(), 0)
  const c: Circuit = { layout: start.layout, target: 'esp32', parts: [], devices: [device] }
  const move: Connection = { kind: 'module', device, index: 0 }
  assert.equal(connectionError(c, move, 'IO35'), 'Occupied')
  for (const pin of ['IO21', 'GND1', 'a3']) assert.equal(connectionError(c, move, pin), 'Incompatible pin')
  const next = connect(c, move, 'IO32')
  assert.deepEqual(next.devices?.[0].pins, [32, 35, 18])
  assert.equal(attached(next).has('IO34'), false)
  assert.equal(connectionError(next, { kind: 'new', from: 'f1', color: '#000000' }, 'IO32'), 'Occupied')
  assert.equal(connect(c, { ...move, index: 2 }, 'IO39'), c)
})
