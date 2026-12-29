import type { Block } from './blocks.ts'
import { profiles } from './profiles.ts'
import type { Circuit, evaluate } from './circuit.ts'
import { gpio } from './hardware.ts'
type Spec = {
  lines: string
  kind: 'gps' | 'winding' | 'rgb' | 'gray' | 'ink' | 'mono' | 'bar' | 'digits' | 'text' | 'radio' | 'sensor'
  width?: number
  height?: number
  label?: string
  min?: number
  max?: number
  initial?: number
  step?: number
}
const rgb = (width: number, height: number, lines = 'SCK MOSI CS DC'): Spec => ({
  kind: 'rgb',
  width,
  height,
  lines,
})
const sensor = (lines: string, label: string, min: number, max: number, initial: number, step = 1): Spec => ({
  kind: 'sensor',
  lines,
  label,
  min,
  max,
  initial,
  step,
})
const radio: Spec = { kind: 'radio', lines: 'TX RX' }
export const ports: Record<string, Spec> = {
  'GPS route replay': {
    kind: 'gps',
    lines: 'TX RX',
    label: 'Route speed (m/s)',
    min: 0,
    max: 30,
    initial: 5,
    step: 1,
  },
  'LoRa link': { ...radio, label: 'Virtual channel', min: 0, max: 15, initial: 1, step: 1 },
  'Motor winding lab': {
    kind: 'winding',
    lines: 'IN',
    label: 'Flyback diode (0 off, 1 on)',
    min: 0,
    max: 1,
    initial: 1,
    step: 1,
  },
  '1.8" ST7735 TFT Display (128x160 SPI)': rgb(128, 160),
  '2.0" ST7789 IPS TFT Display (240x320 SPI)': rgb(240, 320),
  '2.9" Greyscale eInk': { ...rgb(296, 128), kind: 'gray' },
  '2.9" Tri-Color E-Ink': { ...rgb(296, 128), kind: 'ink' },
  '20x4 LCD (Cursor+CGRAM)': { kind: 'text', width: 20, height: 4, lines: 'RS E D4 D5 D6 D7' },
  'LCD Display (16 pin)': { kind: 'text', width: 16, height: 2, lines: 'RS E D4 D5 D6 D7' },
  'Graphic LCD Display (GLCD 128x64)': {
    ...rgb(128, 64, 'RS E D0 D1 D2 D3 D4 D5 D6 D7 CS1 CS2'),
    kind: 'mono',
  },
  'Adafruit 12 NeoPixel Ring': rgb(12, 1, 'DIN'),
  'Adafruit NeoPixel NeoMatrix 8x8 (legacy WS2812B)': rgb(8, 8, 'DIN'),
  'Grove 4-Digit Display': { kind: 'digits', width: 4, height: 1, lines: 'CLK DATA' },
  'Grove Chainable RGB LED V2.0': rgb(1, 1, 'CLK DATA'),
  'Grove LED Bar': { kind: 'bar', width: 10, height: 1, lines: 'CLK DATA' },
  ILI9341: rgb(240, 320),
  'Waveshare 1.28inch Touch LCD': rgb(240, 240),
  DS18B20: sensor('DQ', 'Temperature (°C)', -55, 125, 23, 0.0625),
  'Grove Ultrasonic Ranger': sensor('SIG', 'Range (cm)', 2, 350, 50),
  'HX711 Load Cell (5kg)': sensor('DT SCK', 'Load (g)', 0, 5000, 750),
  'MAX6675 Thermocouple Module': sensor('SCK CS SO', 'Temperature (°C)', 0, 1023.75, 95, 0.25),
  'RC522 RFID Module': sensor('SDA SCK MOSI MISO RST', 'Virtual tag (0 = absent)', 0, 255, 42),
  'HC-05 Bluetooth Classic Module': radio,
  'HM-10 Bluetooth LE Module': radio,
  'Phone (Bluetooth)': radio,
}
export const portSpec = (b: { name: string; path?: string }) =>
  !b.path && Object.hasOwn(ports, b.name) ? ports[b.name] : undefined
export type PortFrame = { pixels?: Uint32Array; text?: string }
type Net = ReturnType<typeof evaluate>
export function portWiring(b: Block, net: Net) {
  const spec = portSpec(b)
  if (!spec || profiles.get(b.name) !== 'io ' + b.pins.join(' ') || b.drive.some((x) => x !== null))
    return 'Restore terminal names and release manual drives'
  const at = (label: string) => b.id + ':' + (b.pins.indexOf(label) + 1)
  const ground = b.pins.find((s) => s === 'GND' || s === 'VSS')
  if (ground) {
    const power = b.pins.find((s) => ['VCC', 'VDD', '3V3'].includes(s))!
    const v = net.read(at(power))
    if (
      net.read(at(ground)) !== 0 ||
      net.net(at(ground)) !== net.net('GND') ||
      typeof v !== 'number' ||
      v < 2.7 ||
      v > (power === '3V3' ? 3.6 : 5.5)
    )
      return 'Check power and common ground'
  }
  const lines = spec.lines.split(' ').map((s) => net.net(at(s)))
  if (
    new Set(lines).size !== lines.length ||
    lines.some((pin) => net.read(pin) === 'Conflict' || ['GND', '5V', '3V3'].some((r) => net.net(r) === pin))
  )
    return 'Separate the signal lines'
  return lines
}
function color(kind: Spec['kind'], v: number) {
  const r = (v >> 16) & 255,
    g = (v >> 8) & 255,
    b = v & 255
  const light = r * 0.299 + g * 0.587 + b * 0.114
  if (kind === 'ink' && r > 128 && r > g * 1.5 && r > b * 1.5) return 0xe2332e
  if (kind === 'ink' || kind === 'mono') return light > 127 ? 0xffffff : 0
  if (kind === 'gray') return 0x555555 * Math.round(light / 85)
  return v & 0xffffff
}
// A simulation-only device API. Signal bindings are resolved on the actual
// breadboard network. No claims about chip command or radio compatibility.
export class PortHub {
  private bindings = new Map<number, { block: string; pins: number[]; checked?: Net }>()
  private incoming = new Map<string, number[]>()
  private last = new Map<string, number>()
  private selected: number[] = []
  frames: Record<string, PortFrame> = {}
  coils = new Map<string, { current: number; voltage: number }>()
  meters = new Map<string, number>()
  dirty = false
  private lookup(ids: number[], c: Circuit, net: Net) {
    const lines = ids.map((i) => net.net(gpio(i, c.target ?? 'uno')))
    const matches = c.blocks?.filter((b) => {
      if (!portSpec(b)) return false
      const wires = portWiring(b, net)
      return Array.isArray(wires) && wires.length === lines.length && wires.every((n, i) => n === lines[i])
    })
    if (matches?.length === 1) return matches[0]
  }
  update(c: Circuit) {
    for (const link of this.bindings.values()) link.checked = undefined
    for (const b of c.blocks ?? []) {
      if (portSpec(b)?.kind !== 'radio') continue
      const prev = this.last.get(b.id)
      if (prev !== undefined && prev !== b.state) {
        const data = Array.from(b.note.slice(0, 160), (s) => s.charCodeAt(0) & 255)
        this.incoming.set(b.id, [...(this.incoming.get(b.id) ?? []), ...data, 10].slice(-256))
      }
      this.last.set(b.id, b.state)
    }
  }
  access(kind: number, id: number, arg: number, c: Circuit, net: Net) {
    if (kind === 20) {
      this.selected = []
      return 0
    }
    if (kind === 21) {
      if (this.selected.length < 16) this.selected.push(id)
      return 0
    }
    if (kind === 22) {
      const b = this.lookup(this.selected, c, net)
      if (!b) return -1
      const handle = c.blocks!.indexOf(b)
      this.bindings.set(handle, { block: b.id, pins: this.selected, checked: net })
      return handle
    }
    const link = this.bindings.get(id)
    if (!link) return NaN
    const b = c.blocks?.[id]
    if (!b || b.id !== link.block) return NaN
    if (link.checked !== net) {
      if (this.lookup(link.pins, c, net) !== b) return NaN
      link.checked = net
    }
    const spec = portSpec(b)!
    const f = (this.frames[b.id] ??= {})
    const w = spec.width ?? 1,
      h = spec.height ?? 1
    if (kind === 23) {
      if (spec.kind === 'winding') {
        const coil = this.coils.get(b.id)
        return (arg ? coil?.voltage : coil?.current) ?? 0
      }
      if (spec.kind === 'gps') {
        // Four 100 metre legs around a local square, starting due east.
        const t = (this.meters.get(b.id) ?? 0) % 400
        const east = Math.max(0, Math.min(100, t, 300 - t)),
          north = Math.max(0, Math.min(100, t - 100, 400 - t))
        return arg === 0 ? 37 + north / 111320 : -122 + east / (111320 * Math.cos((37 * Math.PI) / 180))
      }
      if (spec.kind === 'radio') return this.incoming.get(b.id)?.shift() ?? -1
      if (spec.kind !== 'sensor') return NaN
      return b.setting ?? spec.initial!
    }
    if (!Number.isSafeInteger(arg) || arg < 0) return 0
    if (spec.kind === 'radio') {
      if (kind !== 24) return 0
      const byte = arg & 255
      f.text = ((f.text ?? '') + String.fromCharCode(byte)).slice(-160)
      for (const peer of c.blocks ?? []) {
        if (peer.id === b.id || portSpec(peer)?.kind !== 'radio' || !Array.isArray(portWiring(peer, net)))
          continue
        if (
          (peer.name === 'LoRa link' || b.name === 'LoRa link') &&
          (peer.name !== b.name || (b.setting ?? 1) !== (peer.setting ?? 1))
        )
          continue
        if (peer.name !== b.name && !peer.name.startsWith('Phone') && !b.name.startsWith('Phone')) continue
        this.incoming.set(peer.id, [...(this.incoming.get(peer.id) ?? []), byte].slice(-256))
      }
    } else if (spec.kind === 'text' || spec.kind === 'digits') {
      if (kind !== 25) return 0
      const index = Math.floor(arg / 256),
        code = arg & 255
      if (
        index >= w * h ||
        code < 32 ||
        code > 126 ||
        (spec.kind === 'digits' && code !== 32 && (code < 48 || code > 57))
      )
        return 0
      const text = f.text ?? ' '.repeat(w * h)
      f.text = text.slice(0, index) + String.fromCharCode(code) + text.slice(index + 1)
    } else if (spec.width) {
      const i = Math.floor(arg / 16777216)
      if ((kind !== 26 && kind !== 27) || i >= w * h) return 0
      const pixels = (f.pixels ??= new Uint32Array(w * h))
      if (kind === 27) pixels.fill(color(spec.kind, arg))
      else pixels[i] = color(spec.kind, arg)
    } else return 0
    this.dirty = true
    return 1
  }
}
