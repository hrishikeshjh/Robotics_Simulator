import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { solveBench } from '../src/blockSignals.ts'
import { regulatorLab } from '../src/regulatorLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { motorLab } from '../src/motorLab.ts'
import { createBlock } from '../src/blocks.ts'

for (const target of ['uno', 'esp32'] as const)
  test(target + ' regulator chain reaches the sketch ADC and recovers from undervoltage', () => {
    const project = readProject(encodeProject(regulatorLab(target)))
    const c = project.circuit
    const hw = new Hardware(target, [], c)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: project.code,
      encoding: 'utf8',
    })
    let reading = 0
    const env = {
      drive: hw.drive,
      sense: hw.sense,
      message: () => {},
      number: (n: number) => {
        reading = n
      },
      wait_us: (n: number) => hw.advance(n),
      clock_us: () => hw.us,
    }
    const ex = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))), {
      env,
    }).exports as Record<string, () => void>
    ex.flux_setup()
    for (const [input, ok] of [
      [9, true],
      [7.4, false],
      [7.5, true],
      [20, true],
      [20.1, false],
      [12, true],
    ] as const) {
      c.blocks!.find((b) => b.id === 'U1')!.drive[0] = input
      c.blocks!.reverse()
      hw.setCircuit(c)
      ex.flux_loop()
      const m = solveBench(c, {})
      assert.equal(m.read('U2:3'), ok ? 5 : 'Floating')
      assert.equal(m.read('U3:3'), ok ? 3.3 : 0)
      assert.equal(m.faults.length === 0, ok)
      assert.ok(Math.abs(reading - (ok ? 3.3 : 0)) < 0.01)
    }
  })
test('regulators release disconnected, shorted and manually overridden terminals', () => {
  const c = regulatorLab('uno').circuit
  for (const a of ['U1:2', 'U2:2', 'U3:2', 'U1:1']) {
    const m = solveBench({ ...c, parts: c.parts.filter((p) => p.a !== a) }, {})
    assert.ok(m.faults.length)
    assert.equal(m.read('U3:3'), 0)
  }
  const other = { ...c, parts: [...c.parts, { ...c.parts[0], a: '5V', b: 'b14', id: 'bad' }] }
  assert.match(solveBench(other, {}).warning, /Separate OUT/)
  const b = c.blocks![2]
  b.drive[2] = 1.5
  assert.equal(solveBench(c, {}).read('U3:3'), 1.5)
  b.drive[2] = null
  b.pins[2] = 'CUSTOM'
  assert.equal(solveBench(c, {}).read('U3:3'), 0)
})
test('a regulated logic rail can power the TB6612 with wired power checks enabled', () => {
  const c = motorLab('esp32').circuit
  c.blocks!.push(createBlock(c, { name: 'AMS1117 3.3V Regulator Module' }))
  const lead = c.parts.find((p) => p.a === '3V3')!
  lead.a = 'U6:3'
  c.parts.push({ ...lead, id: 'logic', a: '5V', b: 'U6:1' }, { ...lead, id: 'ground', a: 'GND2', b: 'U6:2' })
  const m = solveBench(c, { IO23: 3.3, IO18: 3.3, IO19: 0, IO25: 3.3 })
  assert.deepEqual(m.faults, [])
  assert.equal(m.read('U4:1'), 6)
})

test('the power tutorial’s 20 kΩ upper resistor produces a third of the regulated voltage', () => {
  for (const target of ['uno', 'esp32'] as const) {
    const lab = regulatorLab(target)
    lab.circuit.parts.find((p) => p.id === 'top')!.ohms = 20000
    const result = solveBench(readProject(encodeProject(lab)).circuit, {})
    const tap = result.read(target === 'uno' ? 'A0' : 'IO34')
    assert.ok(typeof tap === 'number' && Math.abs(tap - 1.1) < 0.001)
  }
})
