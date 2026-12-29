import assert from 'node:assert/strict'
import test from 'node:test'
import { createBlock } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
import { litSegments, displayTypes } from '../src/segments.ts'
for (const [name, { bars, digits }] of displayTypes) {
  test(name + ' uses differential voltage and rejects floating leads or modified pinouts', () => {
    const b = createBlock(start, { name })
    const levels: unknown[] = b.pins.map(() => 'Floating')
    const read = (i: number) => levels[i]
    levels[0] = 5
    const last = bars ? bars : 8 + digits - 1
    assert.equal(litSegments(b, read)!.flat().some(Boolean), false)
    levels[last] = 3.3
    assert.equal(litSegments(b, read)!.flat().some(Boolean), false)
    levels[last] = 0
    const cells = litSegments(b, read)!
    assert.equal(cells.flat().filter(Boolean).length, 1)
    assert.equal(cells.at(-1)![0], true)
    b.pins.reverse()
    assert.equal(litSegments(b, read), undefined)
  })
}
