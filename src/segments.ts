import { type Block } from './blocks.ts'
import { profiles } from './profiles.ts'
import type { Reference } from './inventory.ts'

export const displayTypes = new Map([
  ['Seven Segment Display', { digits: 1, bars: 0 }],
  ['4 Digit Seven Segment Display', { digits: 4, bars: 0 }],
  ['8-Segment LED Bar Graph', { digits: 0, bars: 8 }],
  ['SparkFun 10 Segment LED Bar Graph - Red', { digits: 0, bars: 10 }],
])
export function displayType(item: Reference) {
  if (!item.path) return displayTypes.get(item.name)
}
// Non-loading, instantaneous indication. The voltage across each LED matters,
// including when the common is switched or an anode is manually driven.
export function litSegments(b: Block, read: (i: number) => unknown) {
  const t = displayType(b)
  if (!t || profiles.get(b.name) !== 'io ' + b.pins.join(' ')) return
  const lit = (i: number, j: number) => {
    const a = read(i),
      k = read(j)
    return typeof a === 'number' && typeof k === 'number' && a - k >= 2
  }
  if (t.bars) return [Array.from({ length: t.bars }, (_, i) => lit(i, i + t.bars))]
  return Array.from({ length: t.digits }, (_, d) => Array.from({ length: 8 }, (_, i) => lit(i, 8 + d)))
}
