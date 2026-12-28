import { levelAt, type Edge } from './signals.ts'
export type Protocol = 'I²C' | 'SPI' | 'UART'
export type Word = { us: number; text: string }
const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(2, '0')
// CH1 carries data. CH2 supplies a rising sample clock for I²C and SPI mode 0.
export function decode(
  protocol: Protocol,
  data: Edge[],
  clock: Edge[],
  start: number,
  end: number,
  baud = 9600,
) {
  const words: Word[] = []
  if (protocol === 'UART') {
    if (baud <= 0 || !Number.isFinite(baud)) return words
    const bit = 1e6 / baud
    let next = -Infinity
    for (const [index, { us, level }] of data.entries()) {
      if (level !== 0 || data[index - 1]?.level !== 1 || us < next || us + 9.5 * bit > end) continue
      if (levelAt(data, us + 0.5 * bit) !== 0) continue
      let value = 0,
        valid = true
      for (let j = 0; j < 8; j++) {
        const sample = levelAt(data, us + (1.5 + j) * bit)
        if (sample === null) {
          valid = false
          break
        }
        value |= sample << j
      }
      if (valid && us >= start) {
        const text =
          levelAt(data, us + 9.5 * bit) !== 1
            ? 'Framing error'
            : hex(value) + (value >= 32 && value < 127 ? ' ' + String.fromCharCode(value) : '')
        words.push({ us, text })
      }
      next = us + 9.5 * bit
    }
    return words
  }
  let active = protocol === 'SPI',
    address = true,
    value = 0,
    bits = 0,
    d = 0,
    k = 0
  while (d < data.length || k < clock.length) {
    const change = (data[d]?.us ?? Infinity) < (clock[k]?.us ?? Infinity)
    const { us, level } = change ? data[d++] : clock[k++]
    if (us > end) break
    if (level === null) {
      active = protocol === 'SPI'
      value = bits = 0
      continue
    }
    if (change) {
      if (protocol === 'I²C' && levelAt(clock, us) === 1 && data[d - 2]?.level === (level ? 0 : 1)) {
        active = level === 0
        address = true
        bits = value = 0
      }
      continue
    }
    if (!active || level !== 1 || clock[k - 2]?.level !== 0) continue
    const sample = levelAt(data, us)
    if (sample === null) {
      active = protocol === 'SPI'
      bits = value = 0
      continue
    }
    if (bits < 8) {
      value = value * 2 + sample
      bits++
    } else {
      if (us >= start)
        words.push({
          us,
          text:
            (address ? hex(value >> 1) + (value & 1 ? ' R' : ' W') : hex(value)) +
            (sample ? ' NACK' : ' ACK'),
        })
      address = false
      value = bits = 0
    }
    if (protocol === 'SPI' && bits === 8) {
      if (us >= start) words.push({ us, text: hex(value) })
      bits = value = 0
    }
  }
  return words
}
