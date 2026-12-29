import { defaultModel } from './electronics.ts'
import { terminal, type Block } from './blocks.ts'
import type { evaluate } from './circuit.ts'
export const bridges = [
  'Adafruit DRV8871 Motor Driver',
  'Cytron MD10C Motor Driver',
  'Cytron MDD10A Motor Driver',
  'BTS7960 Motor Driver (IBT-2)',
  'VNH2SP30 Motor Driver Module',
]
export function moduleOutput(
  b: Block,
  net: ReturnType<typeof evaluate>,
  pins: Record<string, number>,
  pwm: Set<string>,
  rail: number,
) {
  if (!defaultModel(b)) return false
  const read = (i: number) => net.read(terminal(b, i))
  const common = (i: number) => net.net(terminal(b, i)) === net.net('GND') && read(i) === 0
  const write = (i: number, v: number) => {
    pins[terminal(b, i)] = v
  }
  const duty = (i: number) => {
    const value = read(i)
    return typeof value !== 'number'
      ? undefined
      : pwm.has(net.net(terminal(b, i)))
        ? Math.min(1, Math.max(0, value / rail))
        : Number(value >= 2)
  }
  const vm = read(0)
  if (!common(1) || typeof vm !== 'number' || vm <= 0) return false
  if (b.name === bridges[3] || b.name === bridges[4]) {
    const bts = b.name === bridges[3]
    const supply = bts ? read(8) : vm
    const a = duty(2),
      d = duty(3),
      en = duty(5),
      v = bts ? 1 : duty(4)
    if (
      !en ||
      v === undefined ||
      typeof supply !== 'number' ||
      supply <= 0 ||
      a === undefined ||
      d === undefined ||
      (bts && (!common(9) || !duty(4)))
    )
      return false
    const out = bts ? 10 : 7
    write(out, supply * a * v)
    write(out + 1, supply * d * v)
    return true
  }
  if (b.name === bridges[0]) {
    const a = duty(2),
      d = duty(3)
    if (a === undefined || d === undefined || (!a && !d)) return false
    write(4, vm * a)
    write(5, vm * d)
    return true
  }
  if (b.name === bridges[1] || b.name === bridges[2]) {
    const count = b.name === bridges[1] ? 1 : 2
    for (let i = 0; i < count; i++) {
      const v = duty(2 + i * 2),
        reverse = duty(3 + i * 2)
      if (v === undefined || reverse === undefined) continue
      const out = 2 + count * 2 + i * 2
      write(out, reverse ? 0 : v * vm)
      write(out + 1, reverse ? v * vm : 0)
    }
    return true
  }
  return false
}
