import type { Model } from './hardware.ts'

export type Reference = { name: string; path?: string }
export type Planned = Reference & { quantity: number }
export const referenceKey = (item: Reference) => item.path?.slice(0, 36) ?? item.name
export const validPath = /^[a-z0-9]{8}-(?:[a-z0-9]{4}-){3}[a-z0-9]{12}(?:\/[a-z0-9-]{1,160})?$/
export const normalizePart = (name: string) => name.toLowerCase().replace(/[^a-z0-9Ωω]/g, '')
export function fromPath(path: string): Reference {
  return { path, name: path.slice(37) || 'Unnamed component' }
}
export function validList(items: unknown): items is Planned[] {
  if (!Array.isArray(items) || items.length > 1000) return false
  const keys = new Set<string>()
  for (const item of items) {
    if (
      !item ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      item.name.length > 160 ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 999 ||
      (item.path !== undefined &&
        (typeof item.path !== 'string' ||
          !validPath.test(item.path) ||
          fromPath(item.path).name !== item.name)) ||
      keys.has(referenceKey(item))
    )
      return false
    keys.add(referenceKey(item))
  }
  return true
}
export function adjustList(list: Planned[], item: Reference, delta: 1 | -1) {
  const key = referenceKey(item)
  const existing = list.find((p) => referenceKey(p) === key)
  if (!existing) return delta === 1 && list.length < 1000 ? [...list, { ...item, quantity: 1 }] : list
  if (existing.quantity === 1 && delta < 0) return list.filter((p) => p !== existing)
  return list.map((p) => (p === existing ? { ...p, quantity: Math.min(999, p.quantity + delta) } : p))
}

// Only map exact picker entries. URL slugs can lose decimal points, package data and polarity.
const equivalents = new Map<string, Model>([
  ['74HC00 Quad NAND', '74HC00'],
  ['74HC02 Quad NOR', '74HC02'],
  ['74HC04 Hex Inverter', '74HC04'],
  ['74HC08 Quad AND', '74HC08'],
  ['74HC11 Triple 3-Input AND Gate', '74HC11'],
  ['74HC32 Quad 2-Input OR Gate', '74HC32'],
  ['74HC86 Quad XOR', '74HC86'],
  ['CD4001 Quad Input NOR Gate IC', 'CD4001'],
  ['CD4011 Quad Input NAND Gate IC', 'CD4011'],
  ['CD4081 Quad Input AND Gate IC', 'CD4081'],
  ['Reed Switch', 'Reed switch'],
  ['Emergency Stop Button (22 mm, 1 NC)', 'Emergency stop NC'],
  ['Toggle Switch SPST', 'Toggle switch SPST'],
  ['Rocker Switch (2-Pin SPST)', 'Rocker switch SPST'],
  ['NTC Thermistor 10K (3950)', 'NTC 10K 3950'],
  ['Analog Sensor (Generic, 3-Pin)', 'Analog sensor'],
  ['28BYJ-48 Stepper Motor', '28BYJ-48'],
  ['Analog Joystick', 'Joystick'],
  ['DHT11 Temperature and Humidity Sensor', 'DHT11'],
  ['DHT22', 'DHT22'],
  ['HC-SR04 Ultrasonic Sensor', 'HC-SR04'],
  ['Limit Switch (Roller Lever Micro Switch)', 'Limit switch'],
  ['Micro servo 9G', 'SG90'],
  ['MQ-135', 'MQ-135'],
  ['MQ-2 Gas Sensor', 'MQ-2'],
  ['MQ-3 Alcohol Sensor', 'MQ-3'],
  ['MQ-5 Gas Sensor', 'MQ-5'],
  ['MQ-7 Carbon Monoxide', 'MQ-7'],
  ['Photoresistor (LDR) Sensor', 'Photoresistor'],
  ['Pushbutton', 'Pushbutton'],
  ['RGB Light (Common Cathode)', 'RGB LED'],
  ['Temperature Sensor (LM35)', 'LM35'],
  ['Trimmer Potentiometer', 'Potentiometer'],
])
export function benchModel(item: Reference) {
  if (item.path) return
  return equivalents.get(item.name)
}
