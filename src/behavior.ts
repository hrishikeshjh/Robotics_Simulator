import { portSpec } from './ports.ts'
import { electrical } from './benchExtras.ts'
import { digitalKinds } from './digital.ts'
import { displayType } from './segments.ts'
import { compactDriver } from './blockSignals.ts'
import { chip } from './bus.ts'
import { controllers, profileKeys } from './controllers.ts'
import { adjustment, switches } from './electronics.ts'
import { bridges } from './extraOutputs.ts'
import type { Reference } from './inventory.ts'
import { matrixName } from './matrix.ts'
import { regulator } from './regulators.ts'
import { stepperDriver } from './stepper.ts'

// Describe the selected device operations supported by an unmodified catalog part.
// Search results from the external documentation index always use custom I/O.
export function extraBehavior(item: Reference) {
  if (item.path) return
  if (item.name === 'Capacitor')
    return 'RC model · Ground − and wire + through a resistor to a GPIO or supply.'
  if (Object.hasOwn(electrical, item.name)) return electrical[item.name]
  if (Object.hasOwn(digitalKinds, item.name)) return digitalKinds[item.name]
  if (displayType(item)) return 'LED display · Live segment voltages'
  if (profileKeys.some((k) => controllers[k].name === item.name))
    return 'Controller preview · GPIO, ADC, PWM and Serial'
  if (bridges.includes(item.name)) return 'Motor driver · Shared ground and averaged PWM'
  if (switches.includes(item.name)) return 'Electronic switch · Ideal threshold model'
  if (item.name === 'Rectifier Diode') return 'Rectifier · Forward conduction and reverse blocking'
  if (adjustment(item)?.label === 'Resistance (Ω)') return 'Variable resistor · Set resistance in ohms'
}
export function behavior(item: Reference) {
  if (item.path) return
  if (portSpec(item)) return 'Simtronix API · Wired ' + portSpec(item)!.kind + ' example'
  const rail = regulator(item)
  if (rail) return 'Regulator · ' + rail.out + ' V output'
  if (compactDriver(item.name)) return 'Dual H-bridge · Averaged PWM'
  if (item.name === matrixName) return 'SPI · 8 × 8 LED matrix'
  if (stepperDriver(item.name)) return 'STEP / DIR · Commanded angle'
  if (chip(item)) return 'I²C · Register or display model'
  return extraBehavior(item)
}
