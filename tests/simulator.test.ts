import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { machine } from '../src/avr.ts'
import { start, evaluate } from '../src/circuit.ts'

const parts = start.parts
test('the packaged sketch executes on the emulated Uno and drives the actual LED branch', () => {
  const sim = machine(readFileSync('src/blink.hex', 'utf8'))
  const on = sim.step(50)
  assert.equal(on.pins.A2, 5)
  assert.equal(on.serial.trim(), 'LED on')
  assert.ok(Math.abs(evaluate(parts, on.pins).currents.l1 - 3000 / 342) < 0.01)
  const off = sim.step(1000)
  assert.equal(off.pins.A2, 0)
  assert.equal(off.serial.trim(), 'LED off')
  assert.equal(evaluate(parts, off.pins).currents.l1, 0)
})
test('the center gap isolates the two terminal banks', () => {
  assert.ok(
    evaluate(
      parts.map((p) => (p.id === 'red' ? { ...p, b: 'e13' } : p)),
      { A2: 5 },
    ).currents.l1 < 0.001,
  )
})
test('a missing ground or reversed diode extinguishes the LED', () => {
  assert.ok(evaluate(parts.slice(1), { A2: 5 }).currents.l1 < 0.001)
  assert.equal(
    evaluate(
      parts.map((p) => (p.kind === 'led' ? { ...p, a: p.b, b: p.a } : p)),
      { A2: 5 },
    ).currents.l1,
    0,
  )
})
test('resistor value changes the current and unsafe loads are flagged', () => {
  const change = (ohms: number) =>
    evaluate(
      parts.map((p) => (p.kind === 'resistor' ? { ...p, ohms } : p)),
      { A2: 5 },
    )
  assert.ok(Math.abs(change(1000).currents.l1 - 2.96) < 0.01)
  assert.match(change(100).warning, /High current/)
  assert.match(evaluate([{ ...parts[0], a: '5V', b: 'GND1' }], {}).warning, /shorted/)
})
