import test from 'node:test'
import assert from 'node:assert/strict'
import { rcLab, winding } from '../src/transients.ts'
import { Hardware } from '../src/compat.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { portLab } from '../src/portLab.ts'
import { createBlock } from '../src/blocks.ts'
for (const board of ['uno', 'esp32'] as const)
  test(board + ' capacitor charges to 63.2% in one RC and decays across the actual network', () => {
    const c = readProject(encodeProject(rcLab(board))).circuit
    const hw = new Hardware(board, [], c)
    const pin = board === 'uno' ? 8 : 18,
      v = board === 'uno' ? 5 : 3.3
    hw.drive(1, pin, 1)
    for (let i = 0; i < 10; i++) hw.advance(10000)
    assert.ok(Math.abs(hw.pins['U1:1'] / v - (1 - Math.exp(-1))) < 1e-6)
    hw.drive(1, pin, 0)
    hw.advance(100000)
    assert.ok(Math.abs(hw.pins['U1:1'] / v - (1 - Math.exp(-1)) * Math.exp(-1)) < 1e-6)
    c.parts.pop()
    hw.setCircuit(c)
    hw.advance(1000)
    assert.equal(hw.pins['U1:1'], undefined)
  })
test('flyback diode bounds the negative pulse and changes decay time', () => {
  const on = winding(0, 3.3, 24, 50000)
  const a = winding(on.current, 0, 0.7, 1000),
    b = winding(on.current, 0, 24, 1000)
  assert.equal(a.voltage, -0.7)
  assert.equal(b.voltage, -24)
  assert.ok(a.current > b.current && b.current > 0)
  assert.equal(winding(b.current, 0, 24, 5000).current, 0)
})
test('virtual LoRa messages stay on the chosen channel', () => {
  const c = portLab('LoRa link', 'uno').circuit
  const other = createBlock(c, { name: 'LoRa link' })
  c.blocks!.push(other)
  ;['5V', 'GND2', 'D4', 'D5'].forEach((b, i) =>
    c.parts.push({ ...c.parts[0], a: 'U2:' + (i + 1), b, id: 'peer' + i }),
  )
  const hw = new Hardware('uno', [], c)
  function bind(pin: number) {
    hw.sense(20, 0, 0)
    hw.sense(21, pin, 0)
    hw.sense(21, pin + 1, 0)
    return hw.sense(22, 0, 0)
  }
  const tx = bind(2),
    rx = bind(4)
  hw.sense(24, tx, 77)
  assert.equal(hw.sense(23, rx, 0), 77)
  other.setting = 2
  hw.setCircuit(c)
  hw.sense(24, tx, 88)
  assert.equal(hw.sense(23, rx, 0), -1)
})

import { execFileSync } from 'node:child_process'
for (const board of ['uno', 'esp32'] as const)
  test(board + ' RC plot runs in the controller worker and measures both half cycles', () => {
    const p = rcLab(board),
      hw = new Hardware(board, [], p.circuit)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const samples: number[] = []
    const ex = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))), {
      env: {
        drive: hw.drive,
        sense: hw.sense,
        number: (n: number) => samples.push(n),
        message: () => {},
        wait_us: (n: number) => hw.advance(n),
        clock_us: () => hw.us,
      },
    }).exports as Record<string, () => void>
    ex.flux_setup()
    ex.flux_loop()
    const rail = board === 'uno' ? 5 : 3.3
    assert.ok(Math.abs(samples[9] - 0.632 * rail) < 0.01)
    assert.ok(samples[49] > 0.99 * rail)
    assert.ok(samples[99] < 0.01 * rail)
  })
