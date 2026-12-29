import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveMounts, steering, pruneAssembly, wheels, validAssembly } from '../src/assembly.ts'
import { standardChassis } from '../src/chassis.ts'
import { pose, advanceRover, sampleWorld } from '../src/rover.ts'
import { scanLab } from '../src/scanLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { Hardware } from '../src/compat.ts'
const joint = { id: 'scanner', x: 2, z: 0, length: 5, height: 6, angle: 0, servo: 'scanner' }
const link = { id: 'sonar', parent: 'scanner', x: 1, z: 0, length: 4, height: 6, angle: 0 }
test('nested mounts rotate in the parent frame and reject cycles and invalid references', () => {
  const d = { ...standardChassis(), joints: [joint, link] }
  const m = resolveMounts(d, { scanner: 180 }).get('sonar')!
  assert.ok(Math.abs(m.x - 2) < 1e-8)
  assert.equal(m.z, 10)
  assert.ok(!validAssembly({ joints: [link, joint] }))
  assert.ok(!validAssembly({ joints: [joint, joint] }))
  const p = scanLab('uno')
  p.circuit.course!.chassis = d
  p.circuit.course!.sonarServo = undefined
  const c = readProject(encodeProject(p)).circuit
  const hw = new Hardware('uno', c.devices!, c)
  const before = hw.rover!.range
  hw.motion.scanner = 180
  hw.setCircuit(c)
  assert.notEqual(hw.rover!.range, before)
  const removed = pruneAssembly({ ...c, devices: c.devices!.filter((v) => v.id !== 'scanner') })
  assert.equal(removed.course!.chassis!.joints!.length, 1)
  assert.equal(removed.course!.chassis!.joints![0].parent, undefined)
})
test('wheel layouts affect contact patches, curvature, and servo steering', () => {
  const c = scanLab('uno').circuit.course!
  const d = standardChassis()
  c.chassis = d
  d.drive = { kind: 'steer', wheelbase: 14, angle: 0, servo: 'scanner' }
  assert.equal(wheels(d.drive).length, 3)
  assert.equal(steering(d.drive, { scanner: 180 }), Math.PI / 4)
  for (const sign of [-1, 1]) {
    const s = pose(c)
    s.angles = { scanner: 90 + sign * 30 }
    advanceRover(s, c, [4, 4], 150000)
    assert.ok(sign * s.yaw > 0)
  }
  d.drive = { kind: 'skid', wheelbase: 12, angle: 0 }
  assert.equal(wheels(d.drive).length, 4)
  const a = pose(c),
    b = pose(c)
  advanceRover(a, c, [6, 0], 100000)
  delete d.drive
  advanceRover(b, c, [6, 0], 100000)
  assert.ok(a.yaw > 0 && a.yaw < b.yaw)
  c.line = [
    [-90, 0],
    [90, 0],
  ]
  d.joints = [{ ...joint, id: 'line-left', z: 12 }]
  assert.deepEqual(sampleWorld(pose(c), c).ir, [0, 1])
})
