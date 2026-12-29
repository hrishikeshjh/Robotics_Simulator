import type { Block } from './blocks.ts'
import { defaultModel } from './electronics.ts'
import type { evaluate } from './circuit.ts'
export const digitalKinds: Record<string, string> = {
  '7 Segment Decoder SN74LS48': 'BCD decoder · active high, decimal inputs',
  '74HC165 Shift Register': 'Parallel load · rising CP, active-low PL',
  '74HC237 3-to-8 Line Decoder with Address Latch': 'Latched address · active-high outputs',
  '74HC595 Shift Register': 'Serial shift · rising SRCLK and RCLK',
  '74HC74 - Dual D-type flip-flop': 'Dual D · active-low preset and clear',
  '74LS138': 'Address decoder · active-low outputs',
  'SR FlipFlop': 'SR latch · active high',
  'T FlipFlop': 'T flip-flop · rising clock',
  'Texas Instruments SN74HC14N — hex Schmitt-trigger inverter': 'Schmitt inverter · 30% / 70% thresholds',
}
type Meter = ReturnType<typeof evaluate>
const masks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
// State exists only for one run. Read an edge once, even when several outputs
// are recalculated during the same write.
export class DigitalChip {
  private prev: number[] = []
  private bits = [0, 0, 0, 0, 0, 0]
  sample(b: Block, net: Meter, rail: number) {
    const out: Record<string, number> = {}
    const pin = (i: number) => b.id + ':' + (i + 1)
    const raw = b.pins.map((_, i) => net.read(pin(i)))
    const virtual = b.name === 'T FlipFlop' || b.name === 'SR FlipFlop'
    const v = virtual ? rail : raw[0]
    if (
      !defaultModel(b) ||
      typeof v !== 'number' ||
      v < 2 ||
      v > 5.5 ||
      (!virtual && (raw[1] !== 0 || net.net(pin(1)) !== net.net('GND')))
    ) {
      this.prev = []
      this.bits.fill(0)
      return out
    }
    const input: number[] = raw.map((a) =>
      typeof a !== 'number' ? -1 : a >= 0.7 * v ? 1 : a <= 0.3 * v ? 0 : -1,
    )
    const edge = (i: number) => input[i] === 1 && this.prev[i] === 0
    const word = (i: number, n: number) =>
      input.slice(i, i + n).reduceRight((a, b) => (a < 0 || b < 0 ? -1 : a * 2 + b), 0)
    const write = (i: number, x: number) => {
      if (x >= 0) out[pin(i)] = (x & 1) * v
    }
    const pair = (i: number, x: number) => {
      if (x >= 0) {
        write(i, x)
        write(i + 1, x ^ 1)
      }
    }
    const bus = (i: number, n: number, x: number) => {
      if (x >= 0) for (let k = 0; k < n; k++) write(i + k, x >> k)
    }
    const m = this.bits,
      s = b.name
    if (s === 'SR FlipFlop') {
      if (input[0] === 1 && input[1] === 1) m[0] = -1
      else if (word(0, 2) > 0) m[0] = input[0]
      pair(2, m[0])
    } else if (s === 'T FlipFlop') {
      if (edge(1) && input[0] === 1) m[0] ^= 1
      pair(2, m[0])
    } else if (s.startsWith('74HC595')) {
      if (edge(4)) m[1] = m[0]
      if (input[6] === 0) m[0] = 0
      else if (input[6] === 1 && edge(3) && input[2] >= 0) m[0] = ((m[0] << 1) | input[2]) & 255
      if (input[5] === 0) bus(7, 8, m[1])
      write(15, m[0] >> 7)
    } else if (s.startsWith('74HC165')) {
      if (input[2] === 0) m[0] = word(6, 8)
      else if (input[2] === 1 && input[4] === 0 && edge(3) && input[5] >= 0)
        m[0] = ((m[0] << 1) | input[5]) & 255
      pair(14, m[0] >> 7)
    } else if (s.startsWith('74HC74')) {
      for (const i of [2, 8]) {
        const k = i === 2 ? 0 : 1
        if (input[i + 2] === 0 && input[i + 3] === 0) {
          write(i + 4, 1)
          write(i + 5, 1)
          continue
        }
        if (input[i + 2] === 0) m[k] = 1
        else if (input[i + 3] === 0) m[k] = 0
        else if (edge(i + 1) && word(i + 2, 2) === 3) m[k] = input[i]
        pair(i + 4, m[k])
      }
    } else if (s.startsWith('74LS138')) {
      const a = word(2, 3),
        en = word(5, 3)
      if (en >= 0 && (en !== 1 || a >= 0)) bus(8, 8, en === 1 ? 255 ^ (1 << a) : 255)
    } else if (s.startsWith('74HC237')) {
      if (input[7] === 0) m[0] = word(2, 3)
      const en = word(5, 2)
      if (en >= 0 && (en !== 1 || m[0] >= 0)) bus(8, 8, en === 1 ? 1 << m[0] : 0)
    } else if (s.startsWith('7 Segment Decoder')) {
      const a = word(2, 4)
      if (input[8] === 0) bus(9, 7, 0)
      else if (input[8] === 1 && input[6] === 0) bus(9, 7, 127)
      else if (word(6, 3) >= 0 && a >= 0 && a <= 9) bus(9, 7, a === 0 && !input[7] ? 0 : masks[a])
    } else if (s.includes('SN74HC14N')) {
      for (let i = 0; i < 6; i++) {
        const n = i * 2 + 2
        if (input[n] >= 0) m[i] = 1 - input[n]
        if (typeof raw[n] === 'number') write(n + 1, m[i])
      }
    }
    this.prev = input
    return out
  }
}
