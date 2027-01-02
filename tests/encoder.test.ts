import test from 'node:test'
import assert from 'node:assert/strict'
import { gpio } from '../src/hardware.ts'
import { Hardware } from '../src/compat.ts'
import { measure } from '../src/meter.ts'
import { roverLab } from '../src/rover.ts'
import { encodeProject, readProject } from '../src/project.ts'

for (const board of ['uno', 'esp32'] as const) {
  const [clk, dt, copy] = board === 'uno' ? [2, 13, 16] : [34, 27, 14]
  const pin = (n: number) => gpio(n, board)
  const rail = board === 'uno' ? 5 : 3.3

  test(board + ' moves a high encoder lead immediately and releases the previous input', () => {
    const c = roverLab(board).circuit
    const hw = new Hardware(board, c.devices!, c)
    hw.rover!.left = 160
    hw.advance(12000)
    assert.equal(hw.sense(2, clk, 0), 1)
    hw.capture.flush()
    const moved = structuredClone(c)
    moved.parts.find((p) => p.id === 'enc0')!.b = pin(dt)
    hw.setCircuit(moved)
    assert.equal(hw.sense(2, clk, 0), 0)
    assert.equal(hw.sense(2, dt, 0), 1)
    const scope = hw.capture.flush()
    assert.deepEqual(scope[pin(clk)].edges, [{ us: 12000, level: null }])
    assert.deepEqual(scope[pin(dt)].edges, [{ us: 12000, level: 1 }])
    const meter = measure(moved, hw, hw.rover)
    assert.equal(meter.describe(pin(clk)).value, 'Floating')
    assert.equal(meter.describe('U6:1').value, rail)
    moved.blocks = moved.blocks!.filter((b) => b.id !== 'U6')
    moved.parts = moved.parts.filter((p) => p.id !== 'enc0')
    hw.setCircuit(moved)
    assert.equal(hw.sense(2, dt, 0), 0)
    assert.equal(hw.pins['U6:1'], undefined)
  })

  test(board + ' reproduces each encoder phase on all connected inputs and detects reverse travel', () => {
    const project = roverLab(board)
    const lead = project.circuit.parts.find((p) => p.id === 'enc0')!
    project.circuit.parts.push(
      { ...lead, id: 'direction', a: 'U6:2', b: pin(dt) },
      { ...lead, id: 'mirror', a: 'b14', b: pin(copy) },
      { ...lead, id: 'clock', a: 'c14' },
    )
    lead.b = 'a14'
    const c = readProject(encodeProject(project)).circuit
    for (const sign of [1, -1]) {
      const hw = new Hardware(board, c.devices!, c)
      hw.rover!.left = sign * 160
      hw.advance(60000)
      const scope = hw.capture.flush()
      const clock = scope[pin(clk)].edges
      assert.deepEqual(scope[pin(copy)].edges, clock)
      const data = scope[pin(dt)].edges
      const pulses = clock.filter((e) => e.level === 1)
      assert.ok(pulses.length >= 3)
      for (const pulse of pulses) {
        const before = data.findLast((e) => e.us <= pulse.us)
        assert.equal(before?.level, sign === 1 ? 1 : 0)
      }
      assert.equal(hw.sense(2, dt, 0), data.at(-1)!.level)
      assert.equal(hw.sense(2, clk, 0), clock.at(-1)!.level)
    }
  })
}

test('fast right wheel resolves both crossings inside one physics step', () => {
  const c = roverLab('uno').circuit
  const lead = c.parts.find((p) => p.id === 'enc1')!
  c.parts.push({ ...lead, id: 'rightDT', a: 'U7:2', b: 'D13' })
  const hw = new Hardware('uno', c.devices!, c)
  hw.rover!.right = 720
  hw.advance(4000)
  const scope = hw.capture.flush()
  const a = scope.D3.edges
  const b = scope.D13.edges
  assert.deepEqual(
    a.map((e) => e.level),
    [0, 1],
  )
  assert.deepEqual(
    b.map((e) => e.level),
    [0, 1, 0],
  )
  assert.ok(b[1].us < 2000 && a[1].us > 2000 && a[1].us < b[2].us && b[2].us < 4000)
  assert.equal(hw.sense(2, 2, 0), 0)
})

test('manual drives override the encoder and restoring the model resumes at the current wheel angle', () => {
  const c = roverLab('uno').circuit
  const hw = new Hardware('uno', c.devices!, c)
  const encoder = c.blocks!.find((b) => b.id === 'U6')!
  encoder.drive[0] = 0
  hw.setCircuit(c)
  hw.rover!.left = 160
  hw.advance(12000)
  assert.equal(hw.sense(2, 2, 0), 0)
  encoder.drive[0] = null
  hw.setCircuit(c)
  assert.equal(hw.sense(2, 2, 0), 1)
  hw.drive(0, 2, 2)
  assert.throws(() => hw.sense(2, 2, 0), /Conflicting signals/)
  hw.drive(0, 2, 1)
  assert.equal(hw.sense(2, 2, 0), 1)
})
