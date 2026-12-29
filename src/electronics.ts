import { portSpec } from './ports.ts'
import type { Block } from './blocks.ts'
import type { Reference } from './inventory.ts'
import { profiles } from './profiles.ts'
export type Control = { label: string; min: number; max: number; initial: number; step: number }
export function adjustment(b: Reference): Control | undefined {
  if (b.path) return
  if (b.name === 'Capacitor') return { label: 'Capacitance (µF)', min: 1, max: 1000, initial: 10, step: 1 }
  const port = portSpec(b)
  if (port?.label)
    return { label: port.label, min: port.min!, max: port.max!, initial: port.initial!, step: port.step! }
  if (b.name === 'Soldered board') return { label: 'Solder mask', min: 0, max: 255, initial: 0, step: 1 }
  if (b.name === 'Rotary Encoder Knob with Push Button')
    return { label: 'Encoder position', min: 0, max: 79, initial: 0, step: 1 }
  if (b.name.startsWith('PAM8403')) return { label: 'Volume (%)', min: 0, max: 100, initial: 50, step: 1 }
  if (/^(SHT|BME280|SCD41|AHT20)/.test(b.name))
    return { label: 'Humidity (%)', min: 0, max: 100, initial: 55, step: 1 }
  if (profiles.get(b.name) === 'io IN+ IN− OUT+ OUT−' || b.name === 'Voltage Regulator')
    return {
      label: 'Output setpoint (V)',
      min: 1.2,
      max: 24,
      step: 0.1,
      initial: b.name.includes('Boost') ? 9 : 3.3,
    }
  if (b.name === 'Solar Panel') return { label: 'Illumination (%)', min: 0, max: 100, step: 1, initial: 100 }
  if (['Force Sensor', 'Rain Sensor Plate (YL-83 / FC-37)'].includes(b.name))
    return { label: 'Resistance (Ω)', min: 100, max: 100000, step: 100, initial: 10000 }
  if (profiles.get(b.name) === 'analog AO VCC GND DO')
    return { label: 'Comparator threshold (%)', min: 0, max: 100, initial: 50, step: 1 }
}
export const switches = ['BC547 Transistor', 'PNP', 'MOSFET', 'IRF520 MOSFET Module', 'ULN2003 motor driver']
export function switchedContacts(
  b: Block,
  read: (i: number) => unknown,
  join: (a: number, b: number) => void,
) {
  const delta = (a: number, b: number) => {
    const u = read(a),
      v = read(b)
    return typeof u === 'number' && typeof v === 'number' ? u - v : NaN
  }
  switch (b.name) {
    case 'MOSFET':
      if (delta(0, 2) >= 2.5) join(1, 2)
      break
    case 'PNP':
      if (delta(0, 1) >= 0.65) join(0, 2)
      break
    case 'BC547 Transistor':
      if (delta(1, 0) >= 0.65) join(0, 2)
      break
    case 'IRF520 MOSFET Module':
      join(3, 4)
      if (delta(2, 1) >= 2.5 && delta(0, 1) >= 2.7) join(1, 5)
      break
    case 'ULN2003 motor driver':
      for (let i = 2; i < 9; i++) if (delta(i, 0) >= 2) join(0, i + 7)
  }
}
export function defaultModel(b: Block) {
  return !b.path && profiles.get(b.name) === 'io ' + b.pins.join(' ') && b.drive.every((v) => v === null)
}
export function parameter(b: Block) {
  return b.setting ?? adjustment(b)?.initial ?? 0
}
