import test from 'node:test'
import assert from 'node:assert/strict'
import { createBlock, type Block } from '../src/blocks.ts'
import { solveBench } from '../src/blockSignals.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { readProject, encodeProject } from '../src/project.ts'
function circuit(name: string, links: Record<number, string> = {}): Circuit {
  const b = createBlock(start, { name })
  const parts = Object.entries(links).map(([k, v]) => ({
    a: 'U1:' + k,
    b: v,
    id: 'w' + k,
    kind: 'wire' as const,
    color: '#ec2722',
    ohms: 0,
  }))
  return { ...start, parts, blocks: [b] }
}
test('comparator DO changes independently of AO and saved thresholds are bounded', () => {
  const c = circuit('Flame Sensor'),
    b = c.blocks![0]
  b.setting = 60
  assert.equal(solveBench(c, {}).read('U1:4'), 0)
  b.setting = 45
  assert.equal(solveBench(c, {}).read('U1:4'), 5)
  assert.equal(solveBench(c, {}).read('U1:1'), 2.5)
  b.setting = 101
  assert.throws(() => readProject(encodeProject({ name: 'sensor', code: '', circuit: c })))
})
