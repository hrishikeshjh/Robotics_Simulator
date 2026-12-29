import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { clearBreadboard, encodeProject, readProject } from '../src/project.ts'
import { scanLab } from '../src/scanLab.ts'

test('mount uses servo travel, trim and saved identity, including after a pin change', () => {
  const p = scanLab('uno')
  const c = p.circuit
  c.devices!.at(-1)!.pins = [16]
  c.course!.sonarAngle = 10
  const hw = new Hardware('uno', c.devices!, c)
  hw.drive(3, 13, 0)
  hw.advance(60000)
  assert.equal(hw.rover!.pan, 0)
  hw.drive(3, 16, 0)
  hw.advance(60000)
  assert.equal(hw.rover!.pan, -30)
  hw.advance(120000)
  assert.equal(hw.rover!.pan, -90)
  assert.ok(hw.rover!.range > 23 && hw.rover!.range < 24)
  c.course!.sonarServo = 'sonar'
  assert.throws(() => readProject(encodeProject(p)), /mount/)
  c.course!.sonarServo = 'missing'
  assert.throws(() => readProject(encodeProject(p)), /mount/)
})

for (const target of ['uno', 'esp32'] as const)
  test(target + ' scan sketch chooses the longer path and stops for a tie or missing echo', () => {
    const project = scanLab(target)
    const p = readProject(encodeProject(project))
    assert.deepEqual(p, project)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const mod = new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64')))
    function run(side: number, disconnected = false) {
      const c = structuredClone(p.circuit)
      c.course!.obstacles = side ? [[-43, side * 33]] : []
      if (disconnected) c.devices = c.devices!.filter((d) => d.id !== 'sonar')
      const hw = new Hardware(target, c.devices!, c)
      const readings: number[] = []
      const env = {
        drive: hw.drive,
        sense: hw.sense,
        message: () => {},
        number: (n: number) => readings.push(n),
        wait_us: (n: number) => hw.advance(n),
        clock_us: () => hw.us,
      }
      const ex = new WebAssembly.Instance(mod, { env }).exports as Record<string, () => void>
      ex.flux_setup()
      for (let i = 0; i < 15; i++) ex.flux_loop()
      const s = hw.rover!
      assert.equal(s.hits, 0)
      assert.equal(s.departures, 0)
      assert.equal(s.pan, 0)
      if (!side || disconnected) assert.equal(s.travel, 0)
      else assert.ok(s.z * -side > 30, JSON.stringify(s))
      return readings
    }
    assert.deepEqual(run(-1), [23, 73])
    assert.deepEqual(run(1), [73, 23])
    assert.deepEqual(run(0), [73, 73])
    assert.deepEqual(run(1, true), [0, 0])
  })

for (const board of ['uno', 'esp32'] as const)
  test(board + ' clears the scanner without orphaning its mount or losing the saved sketch', () => {
    const original = scanLab(board)
    const cleared = clearBreadboard(original)
    assert.equal(original.circuit.course!.sonarServo, 'scanner')
    assert.equal(cleared.circuit.course!.sonarServo, undefined)
    assert.equal(cleared.code, original.code)
    assert.deepEqual(cleared.circuit.course!.obstacles, original.circuit.course!.obstacles)
    assert.deepEqual(readProject(encodeProject(cleared)), cleared)

    const legacy = structuredClone(cleared)
    legacy.circuit.course!.sonarServo = 'scanner'
    assert.deepEqual(readProject(encodeProject(legacy)), cleared)
    legacy.circuit.course!.sonarServo = 'bad mount'
    assert.throws(() => readProject(encodeProject(legacy)), /course/)
  })
