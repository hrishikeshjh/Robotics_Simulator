import { allowed, type SketchPin } from './hardware.ts'
import { boardPins, connectivity, evaluate, type Circuit, type PinModes } from './circuit.ts'
import { copper, sources, family, terminal, type Block } from './blocks.ts'

export function solveBench(c: Circuit, levels: Record<string, number>, modes: PinModes = {}) {
  if (!c.blocks?.length) return evaluate(c.parts, levels, c.target, modes)
  const pins = { ...levels, ...sources(c) }
  let parts = copper(c)
  let supply = evaluate(parts, pins, c.target, modes)
  // Resolve the contacts before sampling VM, GND or enable. The driver and
  // the probes must see the same switched network.
  if (c.blocks.some((b) => family(b) === 'relay')) {
    parts = copper(c, supply.read)
    supply = evaluate(parts, pins, c.target, modes)
  }
  const drivers = c.blocks.filter((b) => family(b) === 'driver')
  if (!drivers.length) return supply
  const rail = c.target === 'esp32' ? 3.3 : 5
  const pwm = new Set(
    Object.keys(modes)
      .filter((pin) => modes[pin] === 'PWM')
      .map(supply.net),
  )
  for (const b of drivers) {
    const voltage = (i: number) => supply.read(terminal(b, i))
    const standby = b.pins[13] === 'STBY'
    const high = (i: number) => {
      const v = voltage(i)
      return typeof v === 'number' && v >= 2
    }
    const vm = voltage(0)
    if (typeof vm !== 'number' || vm <= 0 || voltage(1) !== 0) continue
    if (standby && !high(13)) continue
    for (const i of [2, 7]) {
      // Hardware reports PWM as an average. Only a known PWM net carries
      // duty information. A steady voltage still uses the digital threshold.
      const level = voltage(i)
      let duty = high(i) ? 1 : 0
      if (pwm.has(supply.net(terminal(b, i))) && typeof level === 'number') {
        duty = Math.min(1, Math.max(0, level / rail))
      }
      const a = high(i + 1),
        d = high(i + 2)
      if (!duty && !standby) continue
      if (standby && duty && !a && !d) continue
      const brake = standby && (!duty || (a && d))
      pins[terminal(b, i + 3)] = a && !brake ? vm * duty : 0
      pins[terminal(b, i + 4)] = d && !brake ? vm * duty : 0
    }
  }
  return evaluate(parts, pins, c.target, modes)
}

// Only directly connected, known control inputs can turn a GPIO into an output.
// A shared net, editable name or ambiguous signal always stays an input.
function pattern(b: Block, i: number): SketchPin['pattern'] {
  switch (family(b)) {
    case 'lights':
      return (['red', 'yellow', 'green'] as const)[i]
    case 'relay':
      return i % 4 === 2 ? 'toggle' : undefined
    case 'driver':
      if (i === 2 || i === 7 || i === 13) return 'enable'
      if (i === 3 || i === 8) return 'toggle'
      if (i === 4 || i === 9) return 'reverse'
  }
}

// Derive only numeric GPIO operations. User-entered labels never enter the sketch.
export function blockInputs(c: Circuit) {
  if (!c.blocks?.length) return []
  const result: SketchPin[] = []
  const net = connectivity(copper(c))
  const attached = new Map<string, boolean>()
  const control = new Map<string, SketchPin['pattern']>()
  for (const b of c.blocks)
    b.pins.forEach((_, i) => {
      const id = net(terminal(b, i))
      const adc = (family(b) === 'analog' && i === 0) || b.drive[i] !== null
      if (!attached.has(id)) control.set(id, pattern(b, i))
      else control.delete(id)
      attached.set(id, adc || !!attached.get(id))
    })
  const t = c.target ?? 'uno'
  for (const id of Object.keys(boardPins(t))) {
    if (!/^(D|IO|A)\d+$/.test(id) || !attached.has(net(id))) continue
    const pin = Number(id.replace(/^\D+/, '')) + (id.startsWith('A') ? 14 : 0)
    const analog = !!attached.get(net(id)) && allowed('Analog sensor', t, 0).includes(pin)
    const pullup =
      !analog &&
      c.blocks.some(
        (b) =>
          ['switch', 'spdt', 'dip', 'keypad', 'relay'].includes(family(b)) &&
          b.pins.some((_, i) => net(terminal(b, i)) === net(id)),
      ) &&
      !(t === 'esp32' && pin >= 34)
    if (c.devices?.some((d) => d.pins.includes(pin))) continue
    const item: SketchPin = { pin, analog, pullup }
    const pattern = control.get(net(id))
    const direct = c.parts.some(
      (p) => p.kind === 'wire' && (p.a === id ? p.b : p.b === id ? p.a : '').includes(':'),
    )
    if (pattern && direct && allowed('SG90', t, 0).includes(pin)) item.pattern = pattern
    result.push(item)
  }
  return result
}
