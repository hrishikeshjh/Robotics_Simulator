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
