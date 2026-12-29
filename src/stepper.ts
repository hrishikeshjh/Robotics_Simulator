import { defaultModel } from './electronics.ts'
import { terminal, type Block } from './blocks.ts'
import type { Circuit, evaluate } from './circuit.ts'
export const stepperDriver = (name: string) =>
  [
    'TB6600 Stepper Motor Driver',
    'A4988 Stepper Motor Driver Carrier',
    'DRV8825 Stepper Motor Driver Carrier',
    'TMC2208 Stepper Motor Driver',
    'TMC2209 Stepper Motor Driver',
  ].includes(name)
type Net = ReturnType<typeof evaluate>
export function stepperReady(b: Block, c: Circuit, net: Net) {
  const v = (i: number) => net.read(terminal(b, i))
  if (b.name.startsWith('TB6600')) {
    if (!defaultModel(b)) return 'Restore default terminals and release manual drives'
    if (
      typeof v(10) !== 'number' ||
      Number(v(10)) < 9 ||
      v(11) !== 0 ||
      net.net(terminal(b, 11)) !== net.net('GND')
    )
      return 'Check VCC and GND'
    if (v(1) !== 0 || v(3) !== 0 || typeof v(2) !== 'number') return 'Use common-cathode PUL and DIR'
    if (Number(v(4)) >= 2 && v(5) === 0) return 'Disable input active'
    return c.blocks?.some(
      (m) =>
        m.name === 'Bipolar Stepper Motor (NEMA 17)' &&
        [0, 1, 2, 3].every((i) => net.net(terminal(b, 6 + i)) === net.net(terminal(m, i))),
    )
      ? 'Ready'
      : 'Connect both motor coils'
  }
  const supply = v(0),
    logic = v(2)
  if (b.pins.join(' ') !== 'VMOT GND VIO EN STEP DIR MS1 MS2 A1 A2 B1 B2' || b.drive.some((n) => n !== null))
    return 'Restore default terminals and release manual drives'
  const min = b.name.startsWith('DRV') ? 8.2 : b.name.startsWith('TMC') ? 5 : 8
  if (typeof supply !== 'number' || supply < min) return 'Check VMOT (minimum ' + min + ' V)'
  if (typeof logic !== 'number' || logic < 3 || logic > 5.5) return 'Connect logic power to VIO'
  if (v(1) !== 0 || net.net(terminal(b, 1)) !== net.net('GND')) return 'Connect GND to controller ground'
  if (v(3) !== 0) return 'Drive EN low'
  if (typeof v(5) !== 'number') return 'Connect DIR'
  const motor = c.blocks?.find(
    (m) =>
      m.name === 'Bipolar Stepper Motor (NEMA 17)' &&
      [0, 1, 2, 3].every((i) => net.net(terminal(b, 8 + i)) === net.net(terminal(m, i))),
  )
  if (!motor) return 'Connect both motor coils in A1, A2, B1, B2 order'
  return 'Ready'
}
export function advanceStepper(b: Block, c: Circuit, net: Net, step: string) {
  if (b.name.startsWith('TB6600'))
    return net.net(terminal(b, 0)) === net.net(step) && stepperReady(b, c, net) === 'Ready'
      ? Number(net.read(terminal(b, 2))) >= 2
        ? 1
        : -1
      : 0
  if (net.net(terminal(b, 4)) !== net.net(step) || stepperReady(b, c, net) !== 'Ready') return 0
  const dir = net.read(terminal(b, 5))
  if (typeof dir !== 'number' || (dir > 0.8 && dir < 2)) return 0
  const high = (i: number) => Number(net.read(terminal(b, i))) >= 2
  const setting = Number(high(6)) + 2 * Number(high(7))
  const divisor = b.name.startsWith('TMC') ? [8, 2, 4, 16][setting] : [1, 2, 4, 8][setting]
  return (dir >= 2 ? 1 : -1) / divisor
}
