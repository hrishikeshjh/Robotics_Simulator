import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { solveBench } from '../src/blockSignals.ts'
import { createBlock } from '../src/blocks.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { Hardware } from '../src/compat.ts'
import { motorLab } from '../src/motorLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { connect } from '../src/wires.ts'

test('the driver sees the same normally open and closed contacts as the probe', () => {
  for (const contact of ['U2:5', 'U2:6']) {
    let c: Circuit = { ...start, parts: [], blocks: [] }
    for (const name of ['5V DC Power Supply', '1 Channel 5V Relay Module', 'L298N Motor Driver'])
      c.blocks!.push(createBlock(c, { name }))
    for (const [from, to] of [
      ['U1:1', 'U2:4'],
      [contact, 'U3:1'],
      ['U1:2', 'U3:2'],
      ['D8', 'U2:3'],
      ['D9', 'U3:3'],
      ['D10', 'U3:4'],
      ['D11', 'U3:5'],
    ])
      c = connect(c, { kind: 'new', from, color: '#2477ff' }, to)
    for (const D8 of [0, 5, 0]) {
      const { read } = solveBench(c, { D8, D9: 5, D10: 5, D11: 0 })
      const active = (contact === 'U2:5') === (D8 === 5)
      assert.equal(read('U3:1'), active ? 5 : 'Floating')
      assert.equal(read('U3:6'), read('U3:1'))
      assert.equal(read('U3:7'), active ? 0 : 'Floating')
    }
  }
})

for (const target of ['uno', 'esp32'] as const) {
  test(
    target + ' runs both motors independently, keeps PWM through cutoff and resumes after reconnection',
    () => {
      const lab = motorLab(target)
      const saved = readProject(encodeProject(lab))
      assert.deepEqual(saved, lab)
      const c = saved.circuit
      const hw = new Hardware(target, [], c)
      const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
        input: saved.code,
        encoding: 'utf8',
      })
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
      const outputs = () => {
        const { read } = solveBench(c, hw.pins, hw.modes)
        return ['U4:1', 'U4:2', 'U5:1', 'U5:2'].map((pin) => read(pin))
      }
      ex.flux_setup()
      ex.flux_loop()
      assert.deepEqual(outputs(), [4, 0, 2, 0])
      hw.capture.flush()
      c.blocks![1].state = 0
      hw.setCircuit(c)
      for (let i = 0; i < 4; i++) ex.flux_loop()
      assert.deepEqual(outputs(), Array(4).fill('Floating'))
      assert.equal(hw.us, 2500000)
      const packet = hw.capture.flush()
      for (const pin of target === 'uno' ? ['D5', 'D6'] : ['IO25', 'IO26'])
        assert.ok(packet[pin].edges.some((edge) => edge.us > 2000000))
      assert.equal(readProject(encodeProject(saved)).circuit.blocks![1].state, 0)
      c.blocks![1].state = 1
      hw.setCircuit(c)
      assert.deepEqual(outputs(), [4, 0, 0, 2])
    },
  )
}

test('wired power checks both supplies and each return lead, with a contact to locate', () => {
  const c = motorLab('uno').circuit
  const pins = { D4: 5, D5: 5, D7: 5, D8: 0 }
  for (const [cut, pin] of [
    ['U1:2', 'U1:2'],
    ['GND1', 'U3:2'],
    ['U3:2', 'U3:2'],
    ['5V', 'U3:13'],
    ['U1:1', 'U3:1'],
  ]) {
    const next = { ...c, parts: c.parts.filter((p) => p.a !== cut && p.b !== cut) }
    const result = solveBench(next, pins)
    assert.equal(result.read('U4:1'), 'Floating')
    assert.equal(result.faults[0].pin, pin)
  }
  const fakeRail = { ...c, parts: c.parts.map((p) => (p.a === '5V' ? { ...p, a: 'D12' } : p)) }
  assert.equal(solveBench(fakeRail, { ...pins, D12: 5 }).faults[0].pin, 'U3:13')
  const pack = c.blocks![0]
  for (const v of [2.4, 2.5, 13.5, 13.6]) {
    pack.drive[0] = v
    assert.equal(solveBench(c, pins).read('U4:1'), v >= 2.5 && v <= 13.5 ? v : 'Floating')
  }
  pack.drive[0] = 6
  assert.equal(solveBench(c, { ...pins, D4: 0 }).read('U4:1'), 'Floating')
  assert.equal(solveBench(c, { ...pins, D5: 1 }).read('U4:1'), 0)
  assert.ok(Math.abs(Number(solveBench(c, { ...pins, D5: 1 }, { D5: 'PWM' }).read('U4:1')) - 1.2) < 1e-6)
})

test('L293D and L298N can opt into wired logic power and retain their legacy mode', () => {
  for (const name of ['L293D Motor Driver', 'L298N Motor Driver']) {
    const c = motorLab('uno').circuit
    const driver = createBlock(c, { name })
    c.blocks![2] = { ...driver, id: 'U3', state: 1 }
    c.parts = c.parts.filter((p) => p.b !== 'U3:14')
    const pins = { D5: 5, D7: 5, D8: 0 }
    const output = () => solveBench(c, pins).read('U4:1')
    if (name.startsWith('L298N')) {
      assert.equal(output(), 'Floating')
      c.blocks![0].drive[0] = 7.5
      assert.equal(output(), 7.5)
    } else assert.equal(output(), 6)
    c.blocks![0].drive[0] = 4.5
    assert.equal(output(), 'Floating')
    c.blocks![0].drive[0] = 9
    c.parts = c.parts.filter((p) => p.a !== '5V')
    assert.equal(output(), 'Floating')
    c.blocks![2].state = 0
    assert.equal(output(), 9)
  }
})
