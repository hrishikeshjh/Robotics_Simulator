import type { Block } from './blocks.ts'
import { espRows, type Target, type Device } from './hardware.ts'
export type Kind = 'led' | 'wire' | 'resistor'
export type Part = {
  id: string
  kind: Kind
  bend?: [number, number]
  a: string
  b: string
  color: string
  ohms: number
}
export type Board = 'uno' | 'bread'
export type Layout = Record<Board, [number, number]>
export type Circuit = {
  controller?: string
  course?: import('./rover.ts').Course
  blocks?: Block[]
  layout: Layout
  parts: Part[]
  target?: Target
  devices?: Device[]
}
export type Point = [number, number, number]
export const start: Circuit = {
  layout: { uno: [-5, -14], bread: [12, 36] },
  parts: [
    { id: 'black', kind: 'wire', a: 'GND1', b: 'f4', color: '#242226', ohms: 0 },
    { id: 'red', kind: 'wire', a: 'A2', b: 'f13', color: '#ec2722', ohms: 0 },
    { id: 'r1', kind: 'resistor', a: 'h4', b: 'h12', color: '', ohms: 330 },
    { id: 'l1', kind: 'led', a: 'h13', b: 'i12', color: '#ff2414', ohms: 0 },
  ],
}
export const headers = [
  ['SCL', 'SDA', 'AREF', 'GND0', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'],
  ['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'],
  ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND1', 'GND2', 'VIN'],
  ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'],
]
export const sockets: Record<string, Point> = {}
headers.forEach((pins, i) =>
  pins.forEach((pin, j) => {
    sockets[pin] = [[-17.3, 9.6, -6, 16.1][i] + j * 2.54, 11.6, i < 2 ? -23.15 : 23.15]
  }),
)
export const holes: Record<string, Point> = {}
for (let r = 0; r < 10; r++)
  for (let c = 1; c <= 17; c++)
    holes['abcdefghij'[r] + c] = [(c - 9) * 2.54, 7.4, (r - 4.5) * 2.54 + (r < 5 ? -2.54 : 2.54)]
export const espSockets: Record<string, Point> = {}
espRows.forEach((row, i) =>
  row.forEach((pin, j) => {
    espSockets[pin] = [(j - 9) * 2.54, 5.3, i === 0 ? -12.7 : 12.7]
  }),
)
export const boardPins = (t?: Target) => (t === 'esp32' ? espSockets : sockets)
export function endpoint(id: string, layout: Layout, target?: Target, extra?: Record<string, Point>): Point {
  if (extra && Object.hasOwn(extra, id)) return extra[id]
  const map = boardPins(target)
  const [x, y, z] = map[id] || holes[id],
    [dx, dz] = layout[map[id] ? 'uno' : 'bread']
  return [x + dx, y, z + dz]
}
export const label = (id: string) => (id.startsWith('GND') ? 'GND' : id)
// Only copper, board aliases and jumpers merge nets. Visual wire paths never do.
export function connectivity(parts: Part[]) {
  const parent = new Map<string, string>()
  function net(id: string): string {
    const key = holes[id]
      ? (id[0] < 'f' ? 'top' : 'bottom') + id.slice(1)
      : id === 'SCL'
        ? 'A5'
        : id === 'SDA'
          ? 'A4'
          : label(id)
    return parent.has(key) ? net(parent.get(key)!) : key
  }
  for (const { kind, a, b } of parts) if (kind === 'wire' && net(a) !== net(b)) parent.set(net(a), net(b))
  return net
}

export type PinModes = Record<string, 'Input' | 'Output' | 'Pull-up' | 'PWM' | 'Servo'>
export type Fault = { pin: string; message: string }
export function evaluate(
  parts: Part[],
  pins: Record<string, number>,
  target: Target = 'uno',
  modes: PinModes = {},
) {
  const net = connectivity(parts)
  const fixed = new Map<string, number>()
  const conflicts = new Set<string>()
  const faults: Fault[] = []
  const fault = (pin: string, message: string) => faults.push({ pin, message })
  for (const [id, v] of Object.entries({ ...pins, GND: 0, '5V': 5, '3V3': 3.3, IOREF: 5 })) {
    const key = net(id)
    if (fixed.has(key) && fixed.get(key) !== v) {
      conflicts.add(key)
      const pin = parts.flatMap((p) => [p.a, p.b]).find((p) => net(p) === key) || id
      fault(pin, 'Conflicting outputs or shorted supplies. Separate the drivers at ' + pin + '.')
    }
    fixed.set(key, v)
  }
  const branches = parts.filter((p) => p.kind !== 'wire').map((p) => ({ ...p, u: net(p.a), v: net(p.b) }))
  // A weak modeled pull-up can be overridden by an external driver.
  for (const [pin, mode] of Object.entries(modes)) {
    if (mode === 'Pull-up')
      branches.push({
        id: '@' + pin,
        a: pin,
        b: '',
        kind: 'resistor',
        color: '',
        ohms: 30000,
        u: net(pin),
        v: net(target === 'uno' ? '5V' : '3V3'),
      })
  }
  const nodes = [...new Set(branches.flatMap((p) => [p.u, p.v]))].filter((k) => !fixed.has(k))
  const n = nodes.length
  const volts = (k: string) => fixed.get(k) ?? solution[nodes.indexOf(k)]
  let solution = Array(n).fill(0),
    active = new Set<string>()
  const drop = (color: string) => (color === 'silicon' ? 0.7 : color === '#217aff' ? 3 : 2)
  // Modified conductance matrix with piecewise-linear diodes and very weak ground leakage.
  for (let pass = 0; pass <= branches.length + 2; pass++) {
    const matrix = nodes.map((_, i) =>
      Array.from({ length: n + 1 }, (_, j) => (i === j ? 1e-13 : (0 as number))),
    )
    for (const { u, v, id, kind, ohms, color } of branches) {
      const diode = kind === 'led'
      if (diode && !active.has(id)) continue
      const g = 1 / (diode ? 12 : ohms)
      for (const [a, b, s] of [
        [u, v, 1],
        [v, u, -1],
      ] as const) {
        const i = nodes.indexOf(a),
          j = nodes.indexOf(b)
        if (i < 0) continue
        matrix[i][i] += g
        if (j >= 0) matrix[i][j] -= g
        else matrix[i][n] += fixed.get(b)! * g
        if (diode) matrix[i][n] += s * drop(color) * g
      }
    }
    for (let i = 0; i < n; i++) {
      const d = matrix[i][i]
      for (let j = i; j <= n; j++) matrix[i][j] /= d
      for (let k = 0; k < n; k++)
        if (k !== i) {
          const f = matrix[k][i]
          for (let j = i; j <= n; j++) matrix[k][j] -= f * matrix[i][j]
        }
    }
    solution = matrix.map((row) => row[n])
    const next = new Set(
      branches.filter((p) => p.kind === 'led' && volts(p.u) - volts(p.v) > drop(p.color)).map((p) => p.id),
    )
    if (next.size === active.size && [...next].every((id) => active.has(id))) break
    active = next
  }
  // Matrix leakage stabilizes the solve. It is never a physical return path.
  function connected(seeds: Iterable<string>, includeDiodes: boolean) {
    const seen = new Set(seeds)
    let previous = -1
    while (previous !== seen.size) {
      previous = seen.size
      for (const p of branches) {
        if (p.kind === 'led' && !includeDiodes) continue
        if (seen.has(p.u)) seen.add(p.v)
        if (seen.has(p.v)) seen.add(p.u)
      }
    }
    return seen
  }
  const anchored = connected(fixed.keys(), false)
  const invalid = connected(conflicts, true)
  const currents: Record<string, number> = {}
  const unsafe = new Set<string>()
  for (const p of branches) {
    const delta = volts(p.u) - volts(p.v)
    const ma =
      p.kind === 'led' ? (Math.max(0, delta - drop(p.color)) * 1000) / 12 : (Math.abs(delta) * 1000) / p.ohms
    if (invalid.has(p.u) || !Number.isFinite(ma) || ma > 20) {
      if (!invalid.has(p.u)) fault(p.a, 'High current at ' + p.a + ' — check the series resistor.')
      unsafe.add(p.id)
      continue
    }
    if (p.kind === 'led' && p.color !== 'silicon') {
      if (p.u === p.v) fault(p.a, 'LED leads share one net. Move a lead to a separate strip.')
      else if (anchored.has(p.u) && !anchored.has(p.v) && ma < 0.001)
        fault(p.b, 'Missing return at ' + p.b + '. Connect its strip to GND.')
      else if (delta < -0.1 && anchored.has(p.u) && anchored.has(p.v))
        fault(p.a, 'Reverse-biased LED at ' + p.a + '. Check the polarity.')
    }
    if (ma >= 0.001) {
      anchored.add(p.u)
      anchored.add(p.v)
    }
    currents[p.id] = ma < 0.00001 ? 0 : ma
  }
  if (target === 'esp32') {
    for (const pin of Object.keys(espSockets)) {
      if (/^IO/.test(pin) && anchored.has(net(pin)) && volts(net(pin)) > 3.31)
        fault(pin, pin + ' exceeds 3.3 V. Use a level shifter or a 3.3 V signal.')
    }
  }
  function read(pin: string) {
    const key = net(pin)
    const value = volts(key)
    if (invalid.has(key)) return 'Conflict'
    if (!anchored.has(key)) return 'Floating'
    if (!Number.isFinite(value)) return 'Unsupported'
    return Math.abs(value) < 0.00001 ? 0 : value
  }
  return { net, read, currents, unsafe, faults, warning: faults[0]?.message || '' }
}
