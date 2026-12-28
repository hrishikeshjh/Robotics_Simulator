import type { Circuit } from './circuit.ts'

export type PackState = { amps: number; charge: number }
export type Pack = { resistance: number; capacity: number; initial: number }
export const defaultPack = (): Pack => ({ resistance: 0.45, capacity: 2000, initial: 100 })
export function validPack(p: Pack) {
  return (
    !!p &&
    Number.isFinite(p.resistance) &&
    p.resistance >= 0 &&
    p.resistance <= 2 &&
    Number.isFinite(p.capacity) &&
    p.capacity >= 10 &&
    p.capacity <= 5000 &&
    Number.isFinite(p.initial) &&
    p.initial >= 0 &&
    p.initial <= 100
  )
}
export function roverSource(c: Circuit) {
  return c.course && c.blocks?.find((b) => b.id === 'U1' && !b.path && b.name === '4 x AA Battery Holder')
}
// Simplified Thevenin source. The user's voltage is the full-charge
// open-circuit value. Voltage falls to 80% before the empty-pack cutoff.
export function packVoltage(c: Circuit, state?: PackState) {
  const pack = c.course?.pack
  const full = roverSource(c)?.drive[0]
  if (full == null) return undefined
  if (!pack) return full
  const charge = state?.charge ?? pack.initial
  if (charge <= 0) return 0
  return Math.max(0, full * (0.8 + 0.002 * charge) - pack.resistance * (state?.amps ?? 0))
}
export function discharge(charge: number, amps: number, seconds: number, capacity: number) {
  // mAh × 3.6 = A·s for a full pack.
  return Math.max(0, charge - (100 * amps * seconds) / (3.6 * capacity))
}

// Only charge the template pack for motors still on the switched bridge.
// Other feeds and arbitrary loads have no current model.
export function packChannels(c: Circuit, net: (pin: string) => string) {
  const linked =
    !!roverSource(c) &&
    c.blocks?.some((b) => b.id === 'U3' && b.name === 'SparkFun TB6612FNG Motor Driver' && !b.path) &&
    net('U1:1') === net('U3:1') &&
    net('U1:2') === net('GND')
  return ['U4', 'U5'].map(
    (id) =>
      !!linked &&
      [6, 11].some((first) =>
        [1, 2].some(
          (i) =>
            net(id + ':' + i) === net('U3:' + first) && net(id + ':' + (3 - i)) === net('U3:' + (first + 1)),
        ),
      ),
  )
}
