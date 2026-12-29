import type { Block } from './blocks.ts'
import { profiles } from './profiles.ts'
export const controllers = {
  nano: { name: 'Arduino Nano', rail: 5, adc: 14, count: 8, led: 13, prefix: 'D' },
  mega: { name: 'Arduino Mega 2560', rail: 5, adc: 54, count: 16, led: 13, prefix: 'D' },
  pico: { name: 'Raspberry Pi Pico', rail: 3.3, adc: 26, count: 3, led: 15, prefix: 'GP' },
  nodemcu: { name: 'ESP8266 NodeMCU', rail: 3.3, adc: 17, count: 1, led: 4, prefix: 'IO' },
} as const
export type Controller = keyof typeof controllers
export const profileKeys = Object.keys(controllers) as Controller[]
export function controllerType(b?: Block) {
  if (
    !b ||
    b.path ||
    b.component ||
    b.drive.some((v) => v !== null) ||
    'io ' + b.pins.join(' ') !== profiles.get(b.name)
  )
    return
  return profileKeys.find((k) => controllers[k].name === b.name)
}
export function mappedPin(b: Block, key: Controller, n: number, analog = false) {
  const spec = controllers[key]
  if (analog && spec.prefix === 'D' && n >= 0 && n < spec.count) n += spec.adc
  const channel = n - spec.adc
  if (analog && (channel < 0 || channel >= spec.count)) throw Error('Unavailable ADC channel ' + n)
  if (!analog && ((key === 'nano' && n >= 20) || (key === 'nodemcu' && n === 17)))
    throw Error('Analog-only pin ' + n)
  const label = channel >= 0 && channel < spec.count && key !== 'pico' ? 'A' + channel : spec.prefix + n
  const i = b.pins.indexOf(label)
  if (i < 0) throw Error('Unavailable pin ' + label + ' on ' + b.name)
  return b.id + ':' + (i + 1)
}
