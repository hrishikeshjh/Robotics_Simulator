import { adjustment, parameter, defaultModel } from './electronics.ts'
import { family, terminal, type Block } from './blocks.ts'
import type { Circuit, evaluate, Fault } from './circuit.ts'
import type { Reference } from './inventory.ts'

// Use the documented output-voltage test windows, not absolute maximums.
// The simulator releases OUT outside that window rather than guessing a dropout curve.
export function regulator(ref: Reference & { setting?: number }) {
  if (ref.path) return
  const knob = adjustment(ref)
  if (knob?.label === 'Output setpoint (V)') {
    const out = ref.setting ?? knob.initial
    return ref.name.includes('Boost') ? { out, min: 0.1, max: out } : { out, min: out, max: 24 }
  }
  if (ref.name === '7805 Voltage Regulator (5 V)') return { out: 5, min: 7.5, max: 20 }
  if (ref.name === 'AMS1117 3.3V Regulator Module') return { out: 3.3, min: 4.75, max: 12 }
}
export const automatic = (b: Block) => !!regulator(b) && defaultModel(b)

export function regulatedRails(
  c: Circuit,
  supply: ReturnType<typeof evaluate>,
  pins: Record<string, number>,
  faults: Fault[],
) {
  const { net, read } = supply
  const outputs = new Set<string>()
  const pending = (c.blocks ?? []).filter(automatic)
  if (!pending.length) return outputs
  const ground = net('GND')
  const inputs = new Map<string, number>()
  const fixed = new Set(['GND', '5V', '3V3', 'IOREF', ...Object.keys(pins)].map(net))
  const attached = new Set(c.parts.flatMap((p) => [p.a, p.b]))
  function feed(pin: string) {
    const value = read(pin)
    if (typeof value === 'number') inputs.set(net(pin), value)
  }
  feed('3V3')
  feed('5V')
  for (const b of c.blocks ?? [])
    if (family(b) === 'source' && net(terminal(b, 1)) === ground) feed(terminal(b, 0))
  const destinations = pending.map((b) => net(terminal(b, 2)))
  const warn = (b: Block, i: number, message: string) =>
    faults.push({ pin: terminal(b, i), message: b.id + ' · ' + message })
  // Resolve from real supplies outward, independent of catalog insertion order.
  while (pending.length) {
    const count = pending.length
    for (let i = count - 1; i >= 0; i--) {
      const b = pending[i],
        spec = regulator(b)!
      const input = net(terminal(b, 0)),
        gnd = terminal(b, 1),
        out = terminal(b, 2)
      const value = inputs.get(input)
      if (![0, 1, 2].some((j) => attached.has(terminal(b, j)))) {
        pending.splice(i, 1)
        continue
      }
      if (net(gnd) !== ground || read(gnd) !== 0) warn(b, 1, 'Connect GND to the common return.')
      else if (
        input === net(out) ||
        fixed.has(net(out)) ||
        destinations.filter((n) => n === net(out)).length > 1
      )
        warn(b, 2, 'Separate OUT from other supplies, outputs and ground.')
      else if (value === undefined) continue
      else if (value < spec.min || value > spec.max)
        warn(b, 0, 'IN outside modeled ' + spec.min + '–' + spec.max + ' V range. OUT released.')
      else {
        pins[out] = spec.out
        inputs.set(net(out), spec.out)
        outputs.add(net(out))
      }
      pending.splice(i, 1)
    }
    if (pending.length === count) {
      for (const b of pending) warn(b, 0, 'IN needs a powered rail and a shared source return.')
      break
    }
  }
  return outputs
}
