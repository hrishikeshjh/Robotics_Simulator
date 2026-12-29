import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBlock } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
import { Hardware } from '../src/compat.ts'
import { digitalKinds } from '../src/digital.ts'
function build(prefix: string) {
  const name = Object.keys(digitalKinds).find((s) => s.startsWith(prefix))!
  const b = createBlock(start, { name })
  let next = 2
  const io = new Map<string, number>()
  const c = {
    ...start,
    blocks: [b],
    parts: b.pins.flatMap((label, i) => {
      if (/^\/?[QY]|^[a-g]$|\dY/.test(label)) return []
      const pin = next++
      io.set(label, pin)
      const id = label === 'VCC' ? '5V' : label === 'GND' ? 'GND1' : pin >= 14 ? 'A' + (pin - 14) : 'D' + pin
      return [{ ...start.parts[0], a: id, b: 'U1:' + (i + 1), id: 'w' + i }]
    }),
  }
  const hw = new Hardware('uno', [], c)
  const set = (label: string, value: number) => hw.drive(1, io.get(label)!, value)
  const pulse = (label: string) => {
    set(label, 0)
    set(label, 1)
  }
  const get = (label: string) => hw.pins['U1:' + (b.pins.indexOf(label) + 1)]
  return { set, pulse, get }
}
test('serial shift and parallel load respect enable and latch edges', () => {
  const a = build('74HC595')
  a.set('/SRCLR', 1)
  a.set('/OE', 0)
  a.set('SER', 1)
  a.pulse('SRCLK')
  assert.equal(a.get('Q0'), 0)
  a.pulse('RCLK')
  assert.equal(a.get('Q0'), 5)
  a.set('/OE', 1)
  assert.equal(a.get('Q0'), undefined)
  const b = build('74HC165')
  for (let i = 0; i < 8; i++) b.set('D' + i, Number(i === 7))
  b.set('PL', 0)
  assert.equal(b.get('Q7'), 5)
  b.set('PL', 1)
  b.set('CE', 0)
  b.set('DS', 0)
  b.pulse('CP')
  assert.equal(b.get('Q7'), 0)
})
test('latches, flip-flops and inverters keep independent state', () => {
  const sr = build('SR')
  sr.set('R', 0)
  sr.set('S', 1)
  sr.set('S', 0)
  assert.equal(sr.get('Q'), 5)
  const t = build('T Flip')
  t.set('T', 1)
  t.pulse('CLK')
  assert.equal(t.get('Q'), 5)
  t.pulse('CLK')
  assert.equal(t.get('Q'), 0)
  const d = build('74HC74')
  d.set('PRE1', 1)
  d.set('CLR1', 1)
  d.set('D1', 1)
  d.pulse('CLK1')
  d.set('D1', 0)
  assert.equal(d.get('Q1'), 5)
  const inv = build('Texas')
  inv.set('1A', 0)
  assert.equal(inv.get('1Y'), 5)
  inv.set('1A', 1)
  assert.equal(inv.get('1Y'), 0)
})
test('address decoders and BCD outputs follow the input truth tables', () => {
  for (const prefix of ['74HC237', '74LS138', '7 Segment']) {
    const { get, set } = build(prefix)
    set('A', 1)
    set('B', 0)
    set('C', 0)
    if (prefix === '7 Segment') {
      set('D', 0)
      set('LT', 1)
      set('RBI', 1)
      set('BI', 1)
      assert.equal(get('a'), 0)
      assert.equal(get('b'), 5)
      assert.equal(get('c'), 5)
    } else {
      set('G1', 1)
      if (prefix === '74LS138') {
        set('G2A', 0)
        set('G2B', 0)
        assert.equal(get('Y1'), 0)
        assert.equal(get('Y0'), 5)
      } else {
        set('G2', 0)
        set('LE', 0)
        set('LE', 1)
        set('A', 0)
        assert.equal(get('Y1'), 5)
      }
    }
  }
})
