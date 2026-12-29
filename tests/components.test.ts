import test from 'node:test'
import assert from 'node:assert/strict'
import { referenceComponents, verifyComponent, componentName, componentPins } from '../src/components.ts'
test('all package vectors are independently checked and code fields are forbidden', () => {
  for (const c of referenceComponents) {
    assert.ok(verifyComponent(c))
    for (const i of c.rows.keys()) {
      const bad = structuredClone(c)
      bad.rows[i] ^= 1
      assert.equal(verifyComponent(bad), false)
    }
    for (const patch of [
      { rows: [] },
      { schema: 2 },
      { version: 'latest' },
      { script: 'noop' },
      { model: 'constructor' },
    ])
      assert.equal(verifyComponent({ ...c, ...patch }), false)
  }
})

import { createBlock } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
import { readProject, encodeProject } from '../src/project.ts'
test('a component survives uninstall and altered pin order cannot change behavior', () => {
  for (const component of referenceComponents) {
    const b = createBlock(start, { name: componentName(component), component })
    const p = { name: 'Component', code: '', circuit: { ...start, blocks: [b] } }
    assert.deepEqual(readProject(encodeProject(p)).circuit.blocks![0].pins, componentPins(component))
    b.pins.reverse()
    assert.throws(() => readProject(encodeProject(p)))
  }
})
