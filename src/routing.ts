import {socketMap} from './blocks.ts'
import { endpoint, type Circuit, type Part, type Point } from './circuit.ts'

type Offset = [number, number]

// Share the horizontal profile with the 3D cable mesh and its drag preview.
export function wireOffset(pick: string, length: number, t: number, route?: Offset): Offset {
  const arc = Math.sin(t * Math.PI)
  const bow = (pick === 'A2' ? 1 : -1) * Math.min(6, length * 0.22)
  return [(bow + (route?.[0] ?? 0)) * arc, (route?.[1] ?? 0) * arc]
}

// Greedily minimize top-view overlap. Fixed routes go first and stay untouched.
export function tidyWires(circuit: Circuit) {
  const occupied = new Set<string>()
  const sockets=socketMap(circuit.blocks)
  const point = (id: string) => endpoint(id, circuit.layout, circuit.target,sockets)
  function path(p: Part, a: Point, b: Point, bend?: Offset) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2]
    const length = Math.hypot(dx, b[1] - a[1], dz)
    const steps = Math.min(180, Math.ceil(length + 2 * Math.hypot(...(bend ?? [0, 0]))) + 10)
    const cells = new Set<string>()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const [x, z] = wireOffset(p.a, length, t, bend)
      // Four offset grids keep close parallel cables from hiding across a cell boundary.
      const u = (a[0] + t * dx + x) / 1.25,
        v = (a[2] + t * dz + z) / 1.25
      for (const i of [Math.floor(u), Math.ceil(u)])
        for (const j of [Math.floor(v), Math.ceil(v)]) cells.add(i + ',' + j)
    }
    return cells
  }
  for (const p of circuit.parts) {
    if (p.kind === 'wire' && p.bend)
      for (const cell of path(p, point(p.a), point(p.b), p.bend)) occupied.add(cell)
  }
  let changed = false
  const parts = circuit.parts.map((p) => {
    if (p.kind !== 'wire' || p.bend) return p
    const a = point(p.a),
      b = point(p.b)
    const dx = b[0] - a[0],
      dz = b[2] - a[2]
    const length = Math.hypot(dx, dz) || 1
    let best = p,
      cost = Infinity
    let route = new Set<string>()
    for (const amount of [0, 3, -3, 6, -6, 10, -10, 15, -15]) {
      if (Math.abs(amount) > length / 2) break
      const bend: Offset = [(-dz * amount) / length, (dx * amount) / length]
      const cells = path(p, a, b, bend)
      let score = Math.abs(amount) / 4
      for (const cell of cells) if (occupied.has(cell)) score++
      if (score < cost) {
        cost = score
        route = cells
        best = amount ? { ...p, bend } : p
      }
      if (!cost) break
    }
    for (const cell of route) occupied.add(cell)
    if (best !== p) changed = true
    return best
  })
  return changed ? { ...circuit, parts } : circuit
}
