import assert from 'node:assert/strict'
import test from 'node:test'
import { pose, sampleWorld, course, type Box } from '../src/rover.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { scanLab } from '../src/scanLab.ts'
import { measurementLab } from '../src/measurementLab.ts'
import { Hardware } from '../src/compat.ts'

test('the nearest visible corner wins only inside the configured sonar beam', () => {
  const c = course()
  const s = pose(c)
  // Transducer face at (-71, 0). Closest corner at (-21, 5) is 5.71 degrees off axis.
  c.obstacles = [[-13, 13]]
  assert.equal(sampleWorld(s, c).range, 127)
  c.sonarWidth = 8
  assert.equal(sampleWorld(s, c).range, 127)
  c.sonarWidth = 12
  assert.ok(Math.abs(sampleWorld(s, c).range - Math.hypot(50, 5)) < 1e-8)
  assert.ok(Math.abs(s.echoOffset - Math.atan2(5, 50)) < 1e-8)
  c.obstacles.push([-30, 0])
  assert.equal(sampleWorld(s, c).range, 33)
  assert.equal(s.echoOffset, 0)
  c.sonarWidth = 0
  assert.equal(sampleWorld(s, c).range, 33)
})

test('beam edge can strike the side of a box even when its nearest corner lies outside', () => {
  const c = { ...course(), sonarWidth: 20 }
  const boxes: Box[] = [
    { x: -40, z: 13, w: 20, d: 16 },
    { x: -90, z: 0, w: 8, d: 8 },
  ]
  const s = sampleWorld(pose(c), c, boxes)
  assert.ok(Math.abs(s.range - 5 / Math.sin(Math.PI / 18)) < 1e-8)
  assert.ok(Math.abs(s.echoOffset - Math.PI / 18) < 1e-8)
  c.start = [-80, 0, 180]
  assert.equal(sampleWorld(pose(c), c, boxes).range, 2)
})

for (const target of ['uno', 'esp32'] as const) {
  test(target + ' articulated head reports its actual bearing and counts the same servo once', () => {
    const p = measurementLab(target)
    const c = p.circuit
    const hw = new Hardware(target, c.devices!, c)
    hw.motion.scanner = 60
    hw.setCircuit(c)
    assert.equal(Math.round(hw.rover!.pan), -30)
    c.course!.sonarServo = 'scanner'
    hw.setCircuit(c)
    assert.equal(Math.round(hw.rover!.pan), -30)
    c.course!.sonarAngle = 30
    hw.setCircuit(c)
    assert.ok(Math.abs(hw.rover!.range - (44 - 4 * Math.cos(Math.PI / 6) - 2)) < 1e-7)
  })

  test(target + ' saves beam width, drives the HC-SR04 echo and rejects broken saves', () => {
    const p = scanLab(target)
    const c = p.circuit.course!
    c.wall = 110
    c.sonarWidth = 20
    c.obstacles = [[17, -15]]
    const saved = readProject(encodeProject(p)).circuit
    assert.equal(saved.course!.sonarWidth, 20)
    const hw = new Hardware(target, saved.devices!, saved)
    const sonar = hw.devices.find((d) => d.id === 'sonar')!
    assert.ok(Math.abs(sonar.value - Math.hypot(50, 7)) < 1e-8)
    const [trigger, echo] = sonar.pins
    hw.drive(1, trigger, 1)
    hw.advance(10)
    hw.drive(1, trigger, 0)
    assert.equal(hw.sense(3, echo, 1), Math.round(Math.hypot(50, 7) * 58))
    for (const width of [-1, 31, NaN]) {
      c.sonarWidth = width
      assert.throws(() => readProject(encodeProject(p)), /course/)
    }
  })
}
