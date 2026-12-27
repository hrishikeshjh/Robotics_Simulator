import {socketMap} from './blocks.ts'
import { boardPins, holes, type Circuit, type Part } from './circuit.ts'
import { allowed, gpio, type Device } from './hardware.ts'

export type Connection =
  | { kind: 'new'; from: string; color: string }
  | { kind: 'end'; wire: Part; side: 'a' | 'b' }
  | { kind: 'module'; device: Device; index: number }

export function attached(c: Circuit) {
  return new Set([
    ...c.parts.flatMap((p) => [p.a, p.b]),
    ...(c.devices ?? []).flatMap((d) => d.pins.map((n) => gpio(n, c.target || 'uno'))),
  ])
}
export function connectionError(c: Circuit, edit: Connection, to: string, used = attached(c)) {
  const t = c.target || 'uno'
  const valid = (id: string) => Object.hasOwn(holes, id) || Object.hasOwn(boardPins(t), id) || (id.includes(':')&&Object.hasOwn(socketMap(c.blocks),id))
  if (!valid(to) || (edit.kind === 'new' && !valid(edit.from))) return 'Choose a socket'
  if (edit.kind === 'new') {
    if (edit.from === to) return 'Choose another socket'
    if (c.parts.length >= 100) return 'Part limit reached'
    if (used.has(edit.from)) return 'Source occupied'
  }
  if (edit.kind === 'end' && edit.wire[edit.side] === to) return ''
  if (edit.kind === 'module') {
    if (gpio(edit.device.pins[edit.index], t) === to) return ''
    if (!allowed(edit.device.model, t, edit.index).some((n) => gpio(n, t) === to)) return 'Incompatible pin'
  }
  return used.has(to) ? 'Occupied' : ''
}
export function connect(c: Circuit, edit: Connection, to: string): Circuit {
  if (connectionError(c, edit, to)) return c
  if (edit.kind === 'new')
    return {
      ...c,
      parts: [
        ...c.parts,
        { kind: 'wire', id: crypto.randomUUID(), a: edit.from, b: to, color: edit.color, ohms: 0 },
      ],
    }
  if (edit.kind === 'end') {
    if (to === edit.wire[edit.side]) return c
    return { ...c, parts: c.parts.map((p) => (p.id === edit.wire.id ? { ...p, [edit.side]: to } : p)) }
  }
  const t = c.target || 'uno'
  const next = allowed(edit.device.model, t, edit.index).find((n) => gpio(n, t) === to)!
  if (next === edit.device.pins[edit.index]) return c
  return {
    ...c,
    devices: c.devices!.map((d) =>
      d.id === edit.device.id ? { ...d, pins: d.pins.map((n, i) => (i === edit.index ? next : n)) } : d,
    ),
  }
}
export function strip(pin: string) {
  if (!holes[pin]) return [pin]
  return Array.from(pin[0] < 'f' ? 'abcde' : 'fghij', (letter) => letter + pin.slice(1))
}
