import { electricalOutputs } from './benchExtras.ts'
import { moduleOutput } from './extraOutputs.ts'
import { switches } from './electronics.ts'
import { logicOutputs } from './components.ts'
import { regulatedRails } from './regulators.ts'
import { packVoltage, type PackState } from './pack.ts'
import { allowed, type SketchPin } from './hardware.ts'
import { boardPins, connectivity, evaluate, type Circuit, type Fault, type PinModes } from './circuit.ts'
import { copper, sources, logicRail, family, terminal, type Block } from './blocks.ts'

export const compactDriver = (name: string) =>
  ['DRV8833 Motor Driver', 'L9110S Dual Motor Driver (HG7881)', 'MX1508 Motor Driver'].includes(name)
export const autoBridge = (b: Block) =>
  !b.path &&
  compactDriver(b.name) &&
  b.pins.join(' ') === 'VM GND AIN1 AIN2 BIN1 BIN2 AOUT1 AOUT2 BOUT1 BOUT2' &&
  b.drive.every((v) => v === null)

// Driver state 0 preserves the implicit logic supply in older projects.
// State 1 checks the physical return paths as well as the solved voltages.
function powerFault(
  c: Circuit,
  b: Block,
  supply: ReturnType<typeof evaluate>,
  pwm: Set<string>,
  rail: number,
  regulated: Set<string>,
): Fault | undefined {
  const { net, read } = supply
  const fault = (i: number, reason: string) => ({
    pin: terminal(b, i),
    message: b.id + ' · ' + b.pins[i] + ' ' + reason,
  })
  const gnd = net('GND')
  if (net(terminal(b, 1)) !== gnd || read(terminal(b, 1)) !== 0)
    return fault(1, 'needs a shared ground with the controller.')
  const logic = read(terminal(b, 12))
  const tb = b.pins[13] === 'STBY'
  const [minLogic, maxLogic] = tb ? [2.7, 5.5] : [4.5, 7]
  if (typeof logic !== 'number' || logic < minLogic || logic > maxLogic)
    return fault(12, 'needs ' + minLogic + '–' + maxLogic + ' V logic power.')
  const vm = read(terminal(b, 0))
  // The L298 needs 2.5 V above the input HIGH level. A PWM input
  // reaches the board rail even when the measured mean is much lower.
  let peak = 2.3
  if (b.pins[0] === 'VS') {
    for (const i of [2, 3, 4, 7, 8, 9]) {
      const pin = terminal(b, i)
      const value = read(pin)
      if (typeof value === 'number' && value > 0) peak = Math.max(peak, pwm.has(net(pin)) ? rail : value)
    }
  }
  const [minMotor, maxMotor] = tb ? [2.5, 13.5] : b.pins[0] === 'VCC2' ? [logic, 36] : [peak + 2.5, 46]
  if (typeof vm !== 'number' || vm < minMotor || vm > maxMotor)
    return fault(0, 'needs ' + minMotor + '–' + maxMotor + ' V. Check the motor supply and switch.')
  const supplies = new Set([net('5V'), net('3V3'), ...regulated])
  for (const source of c.blocks ?? []) {
    if (family(source) !== 'source') continue
    const pos = net(terminal(source, 0))
    supplies.add(pos)
    if ((pos === net(terminal(b, 0)) || pos === net(terminal(b, 12))) && net(terminal(source, 1)) !== gnd)
      return { pin: terminal(source, 1), message: 'Connect ' + source.id + ' negative to controller GND.' }
  }
  for (const i of [0, 12]) {
    if (!supplies.has(net(terminal(b, i)))) return fault(i, 'needs a supply rail or battery.')
  }
}

export function solveBench(
  c: Circuit,
  levels: Record<string, number>,
  modes: PinModes = {},
  pack?: PackState,
) {
  if (!c.blocks?.length) return evaluate(c.parts, levels, c.target, modes)
  const pins = { ...levels, ...sources(c) }
  if (c.course?.pack) {
    const volts = packVoltage(c, pack)
    if (volts !== undefined) pins['U1:1'] = volts
  }
  let parts = copper(c)
  let supply = evaluate(parts, pins, c.target, modes)
  // Resolve the contacts before sampling VM, GND or enable. The driver and
  // the probes must see the same switched network.
  if (c.blocks.some((b) => family(b) === 'relay' || switches.includes(b.name))) {
    parts = copper(c, supply.read)
    supply = evaluate(parts, pins, c.target, modes)
  }
  const drivers = c.blocks.filter((b) => family(b) === 'driver' || autoBridge(b))
  const faults: Fault[] = []
  const regulated = regulatedRails(c, supply, pins, faults)
  if (regulated.size) supply = evaluate(parts, pins, c.target, modes)
  for (const b of c.blocks) {
    const extra = electricalOutputs(b, supply, !!c.course)
    if (Object.keys(extra).length) {
      Object.assign(pins, extra)
      supply = evaluate(parts, pins, c.target, modes)
    }
  }
  const gates = c.blocks.filter((b) => b.component && b.drive.every((v) => v === null))
  while (gates.length) {
    const before = gates.length
    for (let i = gates.length - 1; i >= 0; i--) {
      const b = gates[i]
      if (supply.net(terminal(b, 1)) !== supply.net('GND')) continue
      const outputs = logicOutputs(b.component!, (j) => supply.read(terminal(b, j)))
      if (!outputs) continue
      for (const out of outputs) pins[terminal(b, out.index)] = out.value
      gates.splice(i, 1)
    }
    if (gates.length === before) break
    supply = evaluate(parts, pins, c.target, modes)
  }
  const pulseNets = new Set(
    Object.keys(modes)
      .filter((pin) => modes[pin] === 'PWM')
      .map(supply.net),
  )
  const rail = logicRail(c)
  let extra = false
  for (const b of c.blocks) if (moduleOutput(b, supply, pins, pulseNets, rail)) extra = true
  if (extra) supply = evaluate(parts, pins, c.target, modes)
  if (!drivers.length) {
    supply.faults.push(...faults)
    supply.warning = supply.faults[0]?.message || ''
    return supply
  }
  const pwm = pulseNets
  for (const b of drivers) {
    if (autoBridge(b)) {
      // Average voltage model. A pair of undriven inputs never commands motion.
      const vm = supply.read(terminal(b, 0))
      const gnd = terminal(b, 1)
      if (
        typeof vm !== 'number' ||
        vm <= 0 ||
        supply.net(gnd) !== supply.net('GND') ||
        supply.read(gnd) !== 0
      ) {
        faults.push({
          pin: typeof vm !== 'number' || vm <= 0 ? terminal(b, 0) : gnd,
          message: b.id + ' needs VM and a shared ground.',
        })
        continue
      }
      function duty(i: number) {
        const pin = terminal(b, i)
        const v = supply.read(pin)
        if (typeof v !== 'number') return
        return pwm.has(supply.net(pin)) ? Math.max(0, Math.min(1, v / rail)) : Number(v >= 2)
      }
      for (const i of [2, 4]) {
        const a = duty(i),
          d = duty(i + 1)
        if (a === undefined || d === undefined) continue
        if (!a && !d && b.name.startsWith('DRV8833')) continue
        pins[terminal(b, i + 4)] = vm * a
        pins[terminal(b, i + 5)] = vm * d
      }
      continue
    }
    const issue = b.state && powerFault(c, b, supply, pwm, rail, regulated)
    if (issue) {
      faults.push(issue)
      continue
    }
    const voltage = (i: number) => supply.read(terminal(b, i))
    const standby = b.pins[13] === 'STBY'
    const logic = voltage(12)
    const threshold = !b.state ? 2 : standby && typeof logic === 'number' ? 0.7 * logic : 2.3
    const high = (i: number) => {
      const v = voltage(i)
      return typeof v === 'number' && v >= threshold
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
        duty = rail >= threshold ? Math.min(1, Math.max(0, level / rail)) : 0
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
  const solved = evaluate(parts, pins, c.target, modes)
  solved.faults.push(...faults)
  solved.warning = solved.faults[0]?.message || ''
  return solved
}

// Only directly connected, known control inputs can turn a GPIO into an output.
// A shared net, editable name or ambiguous signal always stays an input.
function pattern(b: Block, i: number): SketchPin['pattern'] {
  if (autoBridge(b) && i >= 2 && i < 6) return i % 2 ? 'reverse' : 'toggle'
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
