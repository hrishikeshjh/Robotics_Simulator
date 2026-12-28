import test from 'node:test'
import assert from 'node:assert/strict'
import { series } from '../src/plot.ts'
test('plot groups signed samples and waits for the final newline', () => {
  assert.deepEqual(series('lux:20 error:-1\r\nlux:3e2 error:0\nlux:2'), [
    { name: 'lux', values: [20, 300] },
    { name: 'error', values: [-1, 0] },
  ])
  assert.equal(series('4\n'.repeat(300))[0].values.length, 200)
})
