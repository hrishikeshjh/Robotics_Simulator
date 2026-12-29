import type { Block } from './blocks.ts'
import type { Reference } from './inventory.ts'
import { profiles } from './profiles.ts'
export type Control = { label: string; min: number; max: number; initial: number; step: number }
export function adjustment(b: Reference): Control | undefined {
  if (b.path) return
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
export function defaultModel(b: Block) {
  return !b.path && profiles.get(b.name) === 'io ' + b.pins.join(' ') && b.drive.every((v) => v === null)
}
export function parameter(b: Block) {
  return b.setting ?? adjustment(b)?.initial ?? 0
}
