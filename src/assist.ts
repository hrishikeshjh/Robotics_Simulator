import { chip } from './bus.ts'
import { terminal, terminalName, copper } from './blocks.ts'
import { connect, attached, strip } from './wires.ts'
import { connectivity, holes, type Circuit } from './circuit.ts'
import { gpio, allowed } from './hardware.ts'

export type Proposal = { circuit: Circuit; steps: string[]; warnings: string[] }
export function suggest(c: Circuit, code: string): Proposal {
  let circuit = c
  const steps: string[] = [],
    warnings: string[] = []
  const target = c.target ?? 'uno',
    esp = target === 'esp32'
  const buses = c.blocks?.filter((b) => chip(b)) ?? []
  const addr = new Set<number>()
  function link(from: string, to: string, color: string) {
    const next = connect(circuit, { kind: 'new', from, color }, to)
    if (next === circuit) return false
    circuit = next
    steps.push(terminalName(from, c.blocks) + ' → ' + terminalName(to, c.blocks))
    return true
  }
  for (const b of buses) {
    const n = chip(b)!.address
    if (addr.has(n)) {
      warnings.push(b.id + ' shares address 0x' + n.toString(16) + '. Resolve the address conflict first.')
      continue
    }
    addr.add(n)
    if (b.pins.slice(0, 4).join() !== 'VCC,GND,SDA,SCL' || b.drive.some((v) => v !== null)) {
      warnings.push(b.id + ' has custom pins or manual drives.')
      continue
    }
    const before = circuit,
      start = steps.length
    const required = ['3V3', 'GND1', esp ? 'IO21' : 'A4', esp ? 'IO22' : 'A5']
    for (const [i, pin] of required.entries()) {
      const net = connectivity(copper(circuit)),
        used = attached(circuit),
        from = terminal(b, i)
      if (net(from) === net(pin)) continue
      if (
        used.has(from) ||
        required.some((other) => other !== pin && net(other) === net(pin)) ||
        (!esp && i >= 2 && used.has(i === 2 ? 'SDA' : 'SCL'))
      )
        break
      const color = ['#ec2722', '#242226', '#217aff', '#16a061'][i]
      let socket = Object.keys(holes).find((h) => net(h) === net(pin) && !used.has(h))
      if (!socket) {
        const free = Object.keys(holes).find((h) => strip(h).every((id) => !used.has(id)))
        if (!free || used.has(pin) || !link(pin, free, color)) break
        socket = strip(free)[1]
      }
      if (!link(from, socket, color)) break
    }
    const net = connectivity(copper(circuit))
    if (required.some((pin, i) => net(terminal(b, i)) !== net(pin))) {
      circuit = before
      steps.length = start
      warnings.push(b.id + ' needs manual routing. Existing connections were kept.')
    }
  }
  // Only infer unambiguous literal pin arguments. Do not evaluate sketch text.
  const clean = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"/g, '')
  // Only use the named bindings in a rover project. The physical left
  // and right sensors have the same model, so matching by model is unsafe.
  if (c.course) {
    const assignments = [
      ['sonar', 'trig', 0],
      ['sonar', 'echo', 1],
      ['line-left', 'irL', 0],
      ['line-right', 'irR', 0],
    ] as const
    const pins = new Map<string, number[]>()
    for (const declaration of clean.matchAll(/\bconst\s+int\s+([^;{}]+);/g)) {
      for (const entry of declaration[1].split(',')) {
        const m = entry.match(/^\s*(trig|echo|irL|irR)\s*=\s*(\d+)\s*$/)
        if (m) pins.set(m[1], [...(pins.get(m[1]) ?? []), Number(m[2])])
      }
    }
    for (const [id, key, index] of assignments) {
      const device = circuit.devices?.find(
        (d) => d.id === id && d.model === (id === 'sonar' ? 'HC-SR04' : 'IR line sensor'),
      )
      const values = pins.get(key)
      if (!device || !values) continue
      const pin = values[0]
      if (values.length !== 1 || [...pins.values()].filter((ns) => ns.includes(pin)).length !== 1) {
        warnings.push(key + ' has ambiguous rover pin assignments.')
        continue
      }
      if (device.pins[index] === pin) continue
      const to = gpio(pin, target)
      const next = connect(circuit, { kind: 'module', device, index }, to)
      if (next === circuit)
        warnings.push(id + ' · ' + key + ' cannot use ' + to + '. Check pin availability.')
      else {
        steps.push(id + ' · ' + key + ' · ' + gpio(device.pins[index], target) + ' → ' + to)
        circuit = next
      }
    }
  }
  const byModel = [
    ['SG90', /\.attach\s*\(\s*(\d+)\s*[,)]/g],
    ['DHT11', /\bDHT\s+\w+\s*\(\s*(\d+)\s*,\s*DHT11\s*\)/g],
    ['DHT22', /\bDHT\s+\w+\s*\(\s*(\d+)\s*,\s*DHT22\s*\)/g],
  ] as const
  for (const [model, pattern] of byModel) {
    const devices = c.devices?.filter((d) => d.model === model) ?? []
    const pins = [...new Set(Array.from(clean.matchAll(pattern), (m) => Number(m[1])))]
    if (!devices.length || !pins.length) continue
    if (devices.length !== 1 || pins.length !== 1) {
      warnings.push(model + ' assignments are ambiguous.')
      continue
    }
    const d = devices[0],
      pin = pins[0]
    if (pin === d.pins[0]) continue
    const to = gpio(pin, target)
    if (!allowed(model, target, 0).includes(pin) || attached(circuit).has(to)) {
      warnings.push(model + ' cannot use ' + to + '. Check pin availability.')
      continue
    }
    const next = connect(circuit, { kind: 'module', device: d, index: 0 }, to)
    if (next !== circuit) {
      circuit = next
      steps.push(model + ' · ' + gpio(d.pins[0], target) + ' → ' + to)
    }
  }
  return { circuit, steps, warnings }
}
