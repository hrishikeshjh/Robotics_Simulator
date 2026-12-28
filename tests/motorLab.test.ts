import test from 'node:test'
import assert from 'node:assert/strict'
import { solveBench } from '../src/blockSignals.ts'
import { createBlock } from '../src/blocks.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { connect } from '../src/wires.ts'

test('the driver sees the same normally open and closed contacts as the probe', () => {
  for (const contact of ['U2:5', 'U2:6']) {
    let c: Circuit = { ...start, parts: [], blocks: [] }
    for (const name of ['5V DC Power Supply', '1 Channel 5V Relay Module', 'L298N Motor Driver'])
      c.blocks!.push(createBlock(c, { name }))
    for (const [from, to] of [
      ['U1:1', 'U2:4'],
      [contact, 'U3:1'],
      ['U1:2', 'U3:2'],
      ['D8', 'U2:3'],
      ['D9', 'U3:3'],
      ['D10', 'U3:4'],
      ['D11', 'U3:5'],
    ])
      c = connect(c, { kind: 'new', from, color: '#2477ff' }, to)
    for (const D8 of [0, 5, 0]) {
      const { read } = solveBench(c, { D8, D9: 5, D10: 5, D11: 0 })
      const active = (contact === 'U2:5') === (D8 === 5)
      assert.equal(read('U3:1'), active ? 5 : 'Floating')
      assert.equal(read('U3:6'), read('U3:1'))
      assert.equal(read('U3:7'), active ? 0 : 'Floating')
    }
  }
})
