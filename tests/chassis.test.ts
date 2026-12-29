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
