import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { advanceRover, course, pose, roverLab, sampleWorld, timedCourse } from '../src/rover.ts'
import { Hardware } from '../src/compat.ts'
import { encodeProject, readProject } from '../src/project.ts'

test('range, reflectance and collisions use the saved course geometry', () => {
  const s = pose(),
    c = course()
  assert.deepEqual(sampleWorld(s, c).ir, [1, 1])
  assert.equal(s.range, 127)
  c.wall = -20
  assert.equal(sampleWorld(s, c).range, 49)
  c.obstacles.push([-45, 0])
  assert.equal(sampleWorld(s, c).range, 18)
  advanceRover(s, c, [6, 6], 3000000)
  assert.equal(s.hits, 1)
  assert.ok(s.x <= -63)
  const t = pose()
  advanceRover(t, { ...c, drag: 50 }, [6, 6], 500000)
  assert.ok(t.z < 0)
  const speed = t.left
  advanceRover(t, c, [0, 0], 200000)
  assert.ok(t.left > 0 && t.left < speed)
  const p = roverLab('uno')
  p.circuit.course!.line = [[1200, 0]]
  assert.throws(() => readProject(encodeProject(p)), /course/)
})
for (const board of ['uno', 'esp32'] as const)
  test(board + ' rover reads the course, turns away from walls and emits encoder pulses', () => {
    const project = roverLab(board)
    const p = readProject(encodeProject(project))
    assert.deepEqual(p, project)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const mod = new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64')))
    function run(wall: number, timed = false) {
      const c = structuredClone(p.circuit)
      c.course!.wall = wall
      if (timed) c.course = timedCourse()
      const hw = new Hardware(board, c.devices!, c)
      const env = {
        drive: hw.drive,
        sense: hw.sense,
        message: () => {},
        number: () => {},
        wait_us: (n: number) => hw.advance(n),
        clock_us: () => hw.us,
      }
      const ex = new WebAssembly.Instance(mod, { env }).exports as Record<string, () => void>
      ex.flux_setup()
      while (hw.us < (timed ? 6500000 : 1700000) && !hw.rover!.laps) ex.flux_loop()
      const packet = hw.capture.flush()
      assert.ok(packet[board === 'uno' ? 'D2' : 'IO34'].edges.length > 20)
      assert.ok(packet[board === 'uno' ? 'D12' : 'IO17'].edges.length > 5)
      const snapshot = structuredClone(hw.rover!)
      c.blocks![1].state = 0
      hw.setCircuit(c)
      for (let i = 0; i < 45; i++) ex.flux_loop()
      assert.ok(Math.abs(hw.rover!.left) < 1)
      return snapshot
    }
    const a = run(58),
      b = run(-20)
    assert.deepEqual(run(58), a)
    assert.ok(a.x > b.x)
    assert.ok(Math.abs(b.yaw) > 0.4)
    assert.equal(b.hits, 0)
    const result = run(110, true)
    assert.equal(result.laps, 1)
    assert.equal(result.cleanFinish, true)
    assert.ok(result.finish > 2 && result.finish < 6.5)
  })
test('saved start pose and finish crossing replay at the same virtual time', () => {
  const c = course()
  c.start = [-55, 10, 90]
  c.line = [
    [-55, 10],
    [-55, 50],
  ]
  const s = pose(c)
  advanceRover(s, c, [6, 6], 1000000)
  assert.equal(s.laps, 1)
  assert.ok(s.finish > 0.5 && s.finish < 1)
  assert.ok(Math.abs(s.x + 55) < 0.001)
  const replay = pose(c)
  for (let i = 0; i < 50; i++) advanceRover(replay, c, [6, 6], 20000)
  assert.equal(replay.finish, s.finish)
})

test('sensor mounting angle and spacing change the scene samples and survive save and load', () => {
  const p = roverLab('esp32')
  const c = p.circuit.course!
  c.sonarAngle = 90
  c.spacing = 6
  const loaded = readProject(encodeProject(p)).circuit.course!
  const s = sampleWorld(pose(loaded), loaded)
  assert.equal(s.range, 73)
  assert.deepEqual(s.ir, [0, 0])
  delete c.sonarAngle
  delete c.spacing
  assert.equal(sampleWorld(s, c).range, 127)
  assert.deepEqual(s.ir, [1, 1])
  c.sonarAngle = 91
  assert.throws(() => readProject(encodeProject(p)), /course/)
})

test('motion plots retain a bounded history and use simulated time instead of frame number', async () => {
  const { recordMotion, motionSeries } = await import('../src/plot.ts')
  const s = pose()
  let rows = recordMotion([], s)
  s.elapsed += 50000
  assert.equal(recordMotion(rows, s), rows)
  s.elapsed = 100000
  rows = recordMotion(rows, s)
  s.elapsed = 400000
  s.left = 54
  rows = recordMotion(rows, s)
  assert.deepEqual(motionSeries(rows, 'position')[0].positions, [0, 0.25, 1])
  assert.deepEqual(motionSeries(rows, 'speed')[0].values, [0, 0, 54])
  for (let i = 0; i < 202; i++) {
    s.elapsed += 100000
    rows = recordMotion(rows, s)
  }
  assert.equal(rows.length, 200)
  assert.equal(recordMotion(rows, pose()).length, 1)
})

test('saved ramp profile slows the ascent, speeds descent and allows unpowered rollback', async () => {
  const { terrain } = await import('../src/rover.ts')
  const p = roverLab('uno')
  const c = p.circuit.course!
  c.rampHeight = 5
  c.rampX = -20
  const saved = readProject(encodeProject(p)).circuit.course!
  assert.equal(terrain(saved, -20).height, 5)
  assert.equal(terrain(saved, -58).height, 0)
  const drive = (x: number, volts: number) => {
    const s = pose({ ...saved, start: [x, 0, 0] })
    advanceRover(s, saved, [volts, volts], 120000)
    return s
  }
  const up = drive(-39, 4),
    flat = drive(-80, 4),
    down = drive(-1, 4)
  assert.ok(up.left < flat.left && flat.left < down.left)
  assert.ok(drive(-39, 0).x < -39)
  c.rampHeight = -1
  assert.throws(() => readProject(encodeProject(p)), /course/)
})
