import { boardPins, connectivity, evaluate, holes, type Circuit, type PinModes } from './circuit.ts'
import { gpio, isSwitch, signalNames } from './hardware.ts'

export type Sample = { pins: Record<string, number>; modes: PinModes }
export type Reading = number | 'Conflict' | 'Floating' | 'Unsupported' | 'Stopped'

export function measure(circuit: Circuit, sample: Sample | null) {
  const { parts, target = 'uno', devices = [] } = circuit
  const pins = { ...sample?.pins }
  // The API runtime returns active-low levels for switches and the joystick button.
  for (const d of devices) {
    if (!isSwitch(d.model) && d.model !== 'Joystick' && d.model !== 'IR line sensor') continue
    const pin = gpio(d.pins.at(-1)!, target)
    const active = d.model === 'IR line sensor' ? d.value < 50 : d.pressed
    pins[pin] ??= active ? 0 : target === 'uno' ? 5 : 3.3
  }
  const solved = evaluate(parts, pins, target, sample?.modes)
  // A single commanded servo and a single SG90 make a pin mismatch unambiguous.
  const servos = devices.filter((d) => d.model === 'SG90')
  const commands = Object.keys(sample?.modes ?? {}).filter((id) => sample?.modes[id] === 'Servo')
  const faults = [...solved.faults]
  if (servos.length === 1 && commands.length === 1) {
    const pin = gpio(servos[0].pins[0], target)
    if (pin !== commands[0])
      faults.push({
        pin,
        message:
          'Servo pulses on ' +
          commands[0] +
          ', SG90 on ' +
          pin +
          '. Match the attach pin or move the signal lead.',
      })
  }
  const terminals = Object.keys({ ...boardPins(target), ...holes })
  const modules = new Map<string, string>()
  for (const device of devices)
    device.pins.forEach((n, i) =>
      modules.set(gpio(n, target), device.model + ' ' + signalNames(device.model)[i]),
    )
  function contacts(pin: string) {
    return terminals.filter((id) => solved.net(id) === solved.net(pin))
  }
  function describe(pin: string) {
    const group = contacts(pin)
    const driven = group.find((id) => sample?.modes[id] && sample.modes[id] !== 'Input')
    const io = driven || group.find((id) => /^(D\d+|A\d+|IO\d+)$/.test(id))
    const signal = io && modules.get(io)
    const mode = io ? sample?.modes[io] || 'Input' : undefined
    const unsupported = group.some((id) => /^(NC|VIN|RESET|AREF|EN|CMD|CLK|SD\d)$/.test(id))
    const value: Reading = !sample
      ? 'Stopped'
      : unsupported || (signal && io && !(io in pins))
        ? 'Unsupported'
        : solved.read(pin)
    const high = target === 'uno' ? 5 : 3.3
    const logic =
      typeof value !== 'number' || !io || mode === 'PWM'
        ? ''
        : value < high * 0.25
          ? 'LOW'
          : value > high * 0.75
            ? 'HIGH'
            : 'Indeterminate'
    return { pins: group, io, mode, signal, value, logic }
  }
  return { ...solved, describe, faults, warning: faults[0]?.message || '' }
}

// Drive the isolated passive network with 1 V and sum the test-source current.
// Remap node IDs to prevent the board's powered rails entering this offline test.
export function resistance(circuit: Circuit, from: string, to: string) {
  const net = connectivity(circuit.parts)
  const a = net(from),
    b = net(to)
  if (a === b) return 0
  const resistors = circuit.parts.filter((p) => p.kind === 'resistor')
  const reached = new Set([a])
  for (let pass = 0; pass < resistors.length; pass++) {
    const count = reached.size
    for (const p of resistors) {
      const u = net(p.a),
        v = net(p.b)
      if (reached.has(u)) reached.add(v)
      if (reached.has(v)) reached.add(u)
    }
    if (reached.size === count) break
  }
  if (
    circuit.parts.some((p) => p.kind === 'led' && [net(p.a), net(p.b)].some((k) => reached.has(k) || k === b))
  )
    return 'Isolate the LED'
  if (!reached.has(b)) return 'Open circuit'
  const test = resistors
    .filter((p) => reached.has(net(p.a)))
    .map((p) => ({
      ...p,
      a: '@' + net(p.a),
      b: '@' + net(p.b),
    }))
  const volts = evaluate(test, { ['@' + a]: 1, ['@' + b]: 0 }).read
  let amps = 0
  for (const p of test) {
    if (p.a === '@' + a) amps += (1 - Number(volts(p.b))) / p.ohms
    if (p.b === '@' + a) amps += (1 - Number(volts(p.a))) / p.ohms
  }
  return 1 / amps
}
