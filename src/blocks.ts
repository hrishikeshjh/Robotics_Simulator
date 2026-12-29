import {adjustment,parameter,defaultModel,switchedContacts} from './electronics.ts'
import {controllerType,controllers} from './controllers.ts'
import {verifyComponent,componentName,componentPins,type Component} from './components.ts'
import {chip} from './bus.ts'
import { profiles } from './profiles.ts'
import { fromPath, validPath, type Reference } from './inventory.ts'
import type { Circuit, Part, Point } from './circuit.ts'

export type Block = Reference & {
  component?:Component
  input?: number
  setting?:number
  id: string
  x: number
  z: number
  pins: string[]
  // Volts supplied by the terminal. null leaves the terminal open for measurement.
  drive: (number | null)[]
  state: number
  note: string
}
export const definition = (ref: Reference) =>
  ref.path ? 'io P1 P2 P3 P4' : (profiles.get(ref.name) ?? 'io P1 P2 P3 P4')
export const family = (b: Reference) => definition(b).split(' ')[0]
export const terminal = (b: Block, i: number) => b.id + ':' + (i + 1)
export function terminalName(id: string, blocks: Block[] = []) {
  if (!id.includes(':')) return id
  const [key, n] = id.split(':')
  const b = blocks.find((b) => b.id === key)
  return b ? key + ' · ' + b.pins[Number(n) - 1] : id
}
export function breadStrip(pin: string, blocks: Block[] = []) {
  const [id, num] = pin.split(':')
  const b = blocks.find((b) => b.id === id)
  if (
    !b ||
    family(b) !== 'bread' ||
    !Number.isInteger(+num) ||
    String(+num) !== num ||
    +num < 1 ||
    +num > b.pins.length
  )
    return []
  const offset = Math.floor((+num - 1) / 5) * 5
  return Array.from({ length: 5 }, (_, i) => terminal(b, offset + i))
}
export function blockSize(b: Block) {
  if (family(b) === 'bread') return [(b.pins.length / 10) * 2.54 + 5, 36]
  return [Math.max(32, Math.ceil(b.pins.length / 2) * 4.5 + 4), 23]
}
export function localPin(b: Block, i: number): Point {
  if (family(b) === 'bread') {
    const col = Math.floor(i / 10),
      row = i % 10
    return [(col - (b.pins.length / 10 - 1) / 2) * 2.54, 3.2, (row - 4.5) * 2.54 + (row < 5 ? -2.54 : 2.54)]
  }
  const count = Math.ceil(b.pins.length / 2)
  return [((i % count) - (count - 1) / 2) * 4.5, 4.5, i < count ? -9 : 9]
}
export function socketMap(blocks: Block[] = []) {
  const result: Record<string, Point> = {}
  for (const b of blocks)
    b.pins.forEach((_, i) => {
      const [x, y, z] = localPin(b, i)
      result[terminal(b, i)] = [b.x + x, y, b.z + z]
    })
  return result
}
function defaultPins(ref: Reference) {
  const [kind, ...pins] = definition(ref).split(' ')
  if (kind === 'bread')
    return Array.from(
      { length: Number(pins[0]) * 10 },
      (_, i) => 'abcdefghij'[i % 10] + (Math.floor(i / 10) + 1),
    )
  return kind === 'source' ? ['+', '−'] : pins
}
export function createBlock(c: Circuit, ref: Reference & {component?:Component}): Block {
  if(ref.component && (!verifyComponent(ref.component)||ref.path||ref.name!==componentName(ref.component)))throw Error('Invalid component package')
  const blocks = c.blocks ?? []
  if (blocks.length >= 40) throw Error('This project has reached the 40 catalog module limit.')
  let n = 1
  while ([...blocks, ...c.parts, ...(c.devices ?? [])].some((p) => p.id === 'U' + n)) n++
  const pins = ref.component ? componentPins(ref.component) : defaultPins(ref),
    kind = family(ref)
  const b: Block = {
    ...ref,
    id: 'U' + n,
    x: 0,
    z: 0,
    pins,
    drive: pins.map(() => null),
    state: kind === 'analog' ? 50 : kind === 'switch' ? 1 : 0,
    note: '',
  }
  if (kind === 'source') b.drive = [Number(definition(ref).split(' ')[1]), 0]
  const [width, depth] = blockSize(b)
  const occupied = [
    [...c.layout.uno, 69, 54],
    [...c.layout.bread, 46, 35],
    ...(c.devices ?? []).map((d) => [d.x, d.z, 43, 35]),
    ...blocks.map((o) => [o.x, o.z, ...blockSize(o)]),
  ]
  for (let ring = 1; ; ring++) {
    for (let col = -ring; col <= ring; col++)
      for (let row = -ring; row <= ring; row++) {
        if (Math.max(Math.abs(col), Math.abs(row)) !== ring) continue
        const x = col * 40,
          z = row * 32
        if (
          occupied.every(
            ([a, b, w, h]) => Math.abs(a - x) > (w + width) / 2 + 3 || Math.abs(b - z) > (h + depth) / 2 + 3,
          )
        )
          return { ...b, x, z }
      }
  }
}
export function validBlocks(items: unknown): items is Block[] {
  if (!Array.isArray(items) || items.length > 40) return false
  return (
    items.every((b: Block) => {
      if (
        !b ||
        typeof b.id !== 'string' ||
        !/^U[1-9]\d{0,3}$/.test(b.id) ||
        typeof b.name !== 'string' ||
        (b.component!==undefined ? !verifyComponent(b.component)||b.path!==undefined||b.name!==componentName(b.component)||!Array.isArray(b.pins)||JSON.stringify(b.pins)!==JSON.stringify(componentPins(b.component)) : b.path !== undefined
          ? typeof b.path !== 'string' || !validPath.test(b.path) || fromPath(b.path).name !== b.name
          : !profiles.has(b.name)) ||
        ![b.x, b.z].every((n) => Number.isFinite(n) && Math.abs(n) < 10000) ||
        !Number.isFinite(b.state) ||
        b.state < 0 ||
        b.state > 255 ||
        typeof b.note !== 'string' ||
        b.note.length > 160 ||
        !Array.isArray(b.pins) ||
        !Array.isArray(b.drive) ||
        b.drive.length !== b.pins.length ||
        !b.drive.every((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 24))
      )
        return false
      const range=adjustment(b)
      if(b.setting!==undefined&&(!range||!Number.isFinite(b.setting)||b.setting<range.min||b.setting>range.max))return false
      const spec=chip(b)
      if(b.input!==undefined&&(!Number.isFinite(b.input)||spec?.min===undefined||b.input<spec.min||b.input>spec.max!))return false
      const kind = family(b)
      if (
        kind === 'analog'
          ? b.state > 100
          : !Number.isInteger(b.state) || b.state > (kind === 'dip' ? 255 : kind === 'keypad' ? 16 : 1)
      )
        return false
      if (kind !== 'io' && kind !== 'source' && b.drive.some((v) => v !== null)) return false
      if (kind === 'source' && (b.drive[0] === null || b.drive[1] !== 0)) return false
      if (kind === 'io')
        return (
          b.pins.length > 0 &&
          b.pins.length <= 96 &&
          b.pins.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 20)
        )
      const expected = defaultPins(b)
      return b.pins.length === expected.length && b.pins.every((s, i) => s === expected[i])
    }) && new Set(items.map((b) => b.id)).size === items.length
  )
}
export function removeBlock(c: Circuit, id: string) {
  return {
    ...c,
    ...(c.controller===id?{controller:undefined}:{}),
    blocks: c.blocks?.filter((b) => b.id !== id),
    parts: c.parts.filter((p) => ![p.a, p.b].some((n) => n.startsWith(id + ':'))),
  }
}

// Model internal copper separately from the visible jumpers and the user part limit.
export function copper(c: Circuit, read?: (pin: string) => unknown) {
  if (!c.blocks?.length) return c.parts
  const parts: Part[] = [...c.parts]
  for (const b of c.blocks) {
    const kind = family(b),
      count = b.pins.length
    function link(i: number, j: number) {
      parts.push({
        id: '~' + b.id + '-' + i + '-' + j,
        kind: 'wire',
        a: terminal(b, i),
        b: terminal(b, j),
        color: '',
        ohms: 0,
      })
    }
    if(defaultModel(b)&&b.name==='Soldered board')for(let i=0;i<8;i++)if(parameter(b)&(1<<i))link(i*2,i*2+1)
    if(defaultModel(b)&&b.state&&/^(Micro USB|USB-C) Breakout/.test(b.name))parts.push({kind:'wire',id:'~usb'+b.id,a:terminal(b,count-1),b:'GND',color:'',ohms:0})
    if(defaultModel(b)&&b.name==='Rectifier Diode')parts.push({kind:'led',id:'~diode'+b.id,a:terminal(b,0),b:terminal(b,1),ohms:0,color:'silicon'})
    if(defaultModel(b)&&b.pins.join(' ')==='IN+ IN− OUT+ OUT−')link(1,3)
    if(defaultModel(b)&&adjustment(b)?.label==='Resistance (Ω)')parts.push({id:'~'+b.id,kind:'resistor',a:terminal(b,0),b:terminal(b,1),ohms:parameter(b),color:''})
    if(b.id===c.controller)b.pins.forEach((name,i)=>{
      if(/^GND\d*$/.test(name))parts.push({kind:'wire',id:'~ground'+i,a:terminal(b,i),b:'GND',color:'#222222',ohms:0})
    })
    if (kind === 'bread')
      for (let i = 0; i < count; i++) {
        if (i % 5) link(i, i - (i % 5))
      }
    if (kind === 'join') for (let i = 1; i < count; i++) link(i, 0)
    if (kind === 'pairs' || kind === 'dip')
      for (let i = 0; i < count / 2; i++) {
        if (kind === 'pairs' || b.state & (1 << i)) link(i, i + count / 2)
      }
    if (kind === 'spdt') link(0, b.state ? 2 : 1)
    if (kind === 'switch' && b.state) link(0, 1)
    if (kind === 'keypad' && b.state >= 1 && b.state <= 16)
      link(Math.floor((b.state - 1) / 4), 4 + ((b.state - 1) % 4))
    if(read&&defaultModel(b))switchedContacts(b,i=>read(terminal(b,i)),link)
    if (kind === 'relay')
      for (let i = 2; i < count; i += 4) {
        const v = read?.(terminal(b, i))
        link(i + 1, typeof v === 'number' && v >= 2 ? i + 2 : i + 3)
      }
  }
  return parts
}
export function logicRail(c: Circuit) {
  const key=c.controller&&controllerType(c.blocks?.find(b=>b.id===c.controller))
  return key ? controllers[key].rail : c.target === 'esp32' ? 3.3 : 5
}
export function sources(c: Circuit) {
  const out: Record<string, number> = {}
  const supply = logicRail(c)
  for (const b of c.blocks ?? []) {
    b.drive.forEach((v, i) => {
      if (v !== null) out[terminal(b, i)] = b.name==='Solar Panel'&&!b.path?v*parameter(b)/100:v
    })
    const kind = family(b)
    if(b.id===c.controller)b.pins.forEach((name,i)=>{
      if(name==='3V3'||name==='5V')out[terminal(b,i)]=name==='5V'?5:3.3
    })
    if(defaultModel(b)&&b.state&&/^(Micro USB|USB-C) Breakout/.test(b.name))out[terminal(b,0)]=5
    if (kind === 'digital') out[terminal(b, 0)] = b.state ? supply : 0
    if (kind==='analog'&&b.pins[3]==='DO')out[terminal(b,3)]=b.state>=parameter(b)?supply:0
    if (kind === 'analog')
      out[terminal(b, 0)] = b.name.startsWith('Pressure Transducer')
        ? 0.5 + b.state * 0.04
        : (supply * b.state) / 100
  }
  return out
}
