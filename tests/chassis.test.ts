import test from 'node:test'
import assert from 'node:assert/strict'
import { standardChassis } from '../src/chassis.ts'
import { roverLab, pose, course, advanceRover, sampleWorld } from '../src/rover.ts'
import { encodeProject, readProject } from '../src/project.ts'
const custom = () => ({ ...course(), chassis: standardChassis() })
test('builds round trip geometry without changing legacy saves', () => {
  const p = roverLab('uno')
  assert.deepEqual(readProject(encodeProject(p)), p)
  const c = custom()
  p.circuit.course = c
  c.chassis.panels.push({ x: 4, z: -3, length: 5, width: 6 })
  assert.deepEqual(readProject(encodeProject(p)), p)
  for (const patch of [
    { mass: 0 },
    { track: 0 },
    { panels: [] },
    { panels: [null] },
    { panels: Array(13).fill(c.chassis.panels[0]) },
    { reverseRight: 3 },
  ]) {
    p.circuit.course = { ...c, chassis: { ...c.chassis, ...patch } } as typeof c
    assert.throws(() => readProject(encodeProject(p)), /course/)
  }
})

test('a translated sonar misses a narrow wall and follows yaw', () => {
  const c = custom(),
    s = pose(c)
  c.chassis.sonarX = 12
  assert.equal(sampleWorld(s, c).range, 122)
  s.yaw = Math.PI / 2
  assert.equal(sampleWorld(s, c).range, 61)
  c.chassis.sonarZ = 9
  c.sonarAngle = 90
  assert.equal(sampleWorld(s, c).range, 19)
})

test('track changes turn rate, gearing changes ticks and reversing a wheel spins the rover', () => {
  const c = custom()
  function run() {
    const s = pose(c)
    advanceRover(s, c, [6, 6], 300000)
    return s
  }
  const base = run()
  c.chassis.driveRatio = 2
  assert.ok(run().ticks[0] < base.ticks[0])
  c.chassis.reverseRight = true
  const spin = run()
  assert.ok(spin.yaw > 0)
  assert.equal(spin.travel, 0)
  c.chassis.track = 30
  assert.ok(Math.abs(run().yaw - spin.yaw / 2) < 1e-6)
})

test('a front bumper stops the chassis before the wall', () => {
  const c = custom()
  c.wall = -20
  const run = () => {
    const s = pose(c)
    advanceRover(s, c, [6, 6], 1800000)
    return s
  }
  const base = run()
  c.chassis.panels.push({ x: 15, z: 0, length: 6, width: 4 })
  const bumped = run()
  assert.equal(bumped.hits, 1)
  assert.ok(base.x - bumped.x > 9)
})

test('low friction and payload affect travel independently of wheel rotation', () => {
  const c = custom()
  function run() {
    const s = pose(c)
    advanceRover(s, c, [6, 6], 200000)
    return s
  }
  const base = run()
  c.chassis.mass = 4800
  const heavy = run()
  c.chassis.friction = 0.05
  const ice = run()
  assert.ok(base.travel > heavy.travel && heavy.travel > ice.travel)
  assert.ok(ice.slip > heavy.slip)
  assert.deepEqual(base.ticks, ice.ticks)
})

test('a powered jam draws current, reports an impact and releases on cutoff', () => {
  const c = custom()
  c.wall = -40
  const s = pose(c)
  advanceRover(s, c, [6, 6], 900000)
  assert.ok(s.blocked && s.impact > 0 && s.contactForce > 0 && s.amps > 0.9)
  advanceRover(s, c, [0, 0], 2000)
  assert.equal(s.contactForce, 0)
})

test('odometry diverges on ice and rotation has signed yaw', () => {
  const c = custom(),
    s = pose(c)
  c.chassis.friction = 0.1
  advanceRover(s, c, [6, 6], 160000)
  assert.ok(s.odometry > s.travel && s.acceleration > 0)
  assert.equal(s.yawRate, 0)
  advanceRover(s, c, [6, -6], 300000)
  assert.ok(s.yawRate > 0)
})

test('plot samples retain independent wheel and chassis distances', async () => {
  const { recordMotion, motionSeries } = await import('../src/plot.ts')
  const s = pose()
  s.odometry = 20
  s.travel = 15
  assert.deepEqual(
    motionSeries(recordMotion([], s), 'distance').map((k) => k.values),
    [[20], [15]],
  )
})

test('trace export uses ms and leaves missing voltages blank', async () => {
  const { motionCsv } = await import('../src/plot.ts')
  const s = pose()
  s.elapsed = 120000
  const rows = motionCsv([s]).trim().split('\n')
  assert.equal(rows[1].split(',')[0], '120')
  assert.equal(rows[1].split(',')[rows[0].split(',').indexOf('voltage')], '')
})

test('calibration aligns unequal clocks without extrapolation or data imputation', async () => {
  const { compareTraces } = await import('../src/calibration.ts')
  const sim = 'ms,left,amps\n10,5,\n20,9,1'
  assert.deepEqual(compareTraces(sim, 'ms,amps,left\n0,3,4\n15,4,8\n20,1,8'), [
    { channel: 'left', samples: 2, rmse: 1, maxError: 1 },
    { channel: 'amps', samples: 1, rmse: 0, maxError: 0 },
  ])
  assert.throws(() => compareTraces(sim, 'ms,left\n1,2\n2,3'), /overlap/)
  assert.throws(() => compareTraces(sim, 'ms,left\n2,3\n2,9'), /increasing/)
})

test('IMU exposes yaw, clips overload and honors manual mode', async () => {
  const { lightLab } = await import('../src/lightLab.ts')
  const { Bus } = await import('../src/bus.ts')
  const { solveBench } = await import('../src/blockSignals.ts')
  const c = lightLab('uno').circuit
  c.course = course()
  c.blocks![0].name = 'MPU6050 Accelerometer + Gyroscope'
  const s = pose()
  s.acceleration = 100
  s.yawRate = -20
  const bus = new Bus('uno'),
    net = solveBench(c, {})
  const access = (n: number, x = 0) => bus.access(n, 0x68, x, 0, c, net, s)
  const read = (r: number) => {
    access(11)
    access(12, r)
    access(13)
    assert.equal(access(14, 2), 2)
    return ((access(16) << 24) | (access(16) << 16)) >> 16
  }
  assert.equal(read(0x3b), 32767)
  assert.equal(read(0x47), -2620)
  c.course.manual = true
  assert.equal(read(0x47), 0)
})

test('slip reports lost rim speed during partial grip and sustained contact', () => {
  const c = custom()
  c.grip = 50
  const s = pose(c)
  advanceRover(s, c, [5, 5], 500000)
  assert.ok(Math.abs(s.slip - s.velocity) < 0.1)
  c.wall = s.x + 12
  advanceRover(s, c, [5, 5], 500000)
  assert.ok(s.blocked)
  assert.ok(s.slip > 40)
})
