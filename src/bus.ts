import type { PortFrame } from './ports.ts'
import { Instrument, instruments, busPins } from './instruments.ts'
import { defaultModel } from './electronics.ts'
import { Climate, climateChips } from './climate.ts'
import { parameter } from './electronics.ts'
import type { Pose } from './rover.ts'
import type { EdgeCapture } from './signals.ts'
import { terminal, type Block } from './blocks.ts'
import type { Circuit, evaluate } from './circuit.ts'
import { gpio, type Target } from './hardware.ts'

type Pins = ReturnType<typeof evaluate>
export const chips: Record<
  string,
  { address: number; label?: string; min?: number; max?: number; value?: number }
> = {
  ...climateChips,
  ...instruments,
  '16x2 I2C LCD': { address: 0x27 },
  'BH1750 Light Sensor (GY-302)': { address: 0x23, label: 'Light · lx', min: 0, max: 5000, value: 720 },
  'MPU6050 Accelerometer + Gyroscope': { address: 0x68, label: 'Tilt X · °', min: -90, max: 90, value: 0 },
  'Adafruit 24LC32 I2C EEPROM': { address: 0x50 },
  'BMP280 Sensor Module (GY-BMP280, 3.3 V)': {
    address: 0x76,
    label: 'Temperature · °C',
    min: -20,
    max: 60,
    value: 25,
  },
  'OLED 128x64 I2C Monochrome Display VDD-GND': { address: 0x3c },
  '1.3" OLED 128x64 I2C (SH1106)': { address: 0x3c },
  'DS3231 RTC Module (ZS-042)': { address: 0x68 },
  'DS1307 RTC': { address: 0x68 },
}
export function chip(b: { path?: string; name: string }) {
  return b.path || !Object.hasOwn(chips, b.name) ? undefined : chips[b.name]
}
export function busStatus(
  b: Block,
  net: Pins,
  t: Target,
  sda = t === 'uno' ? 18 : 21,
  scl = t === 'uno' ? 19 : 22,
  branch?: string[],
) {
  if (!chip(b)) return 'Unsupported'
  if (!defaultModel(b)) return 'Restore default pins and release manual drives'
  const [gnd, data, clock] = busPins(b)
  const v = net.read(terminal(b, 0))
  if (
    typeof v !== 'number' ||
    v < 2.7 ||
    v > (/^(BMP|SHT40)/.test(b.name) ? 3.6 : 5.5) ||
    net.read(terminal(b, gnd)) !== 0 ||
    net.net(terminal(b, gnd)) !== net.net('GND')
  )
    return 'Check VCC and common GND'
  const a = branch?.[0] ?? gpio(sda, t),
    k = branch?.[1] ?? gpio(scl, t)
  if (
    net.net(a) === net.net(k) ||
    net.net(terminal(b, data)) !== net.net(a) ||
    net.net(terminal(b, clock)) !== net.net(k)
  )
    return 'Connect SDA to ' + a + ' and SCL to ' + k
  if ([a, k].some((p) => net.read(p) === 'Conflict' || net.read(p) === 0)) return 'Bus held low or shorted'
  return 'Connected'
}
const hex = (value: number) => value.toString(16).toUpperCase().padStart(2, '0')
export type BusFrame = {
  ports?: Record<string, PortFrame>
  matrix: Record<string, Uint8Array>
  log: string[]
  lcd: Record<string, string>
  oled: Record<string, Uint8Array>
}
class Memory {
  instrument: Instrument
  constructor(name: string) {
    this.instrument = new Instrument(name)
  }
  climate = new Climate()
  data = new Uint8Array(4096)
  at = 0
  page = 0
  hi = -1
  prev = 0
  cells = Array<string>(32).fill(' ')
  lcd(v: number) {
    if (this.prev & 4 && !(v & 4)) {
      if (this.hi < 0) this.hi = v & 240
      else {
        const n = this.hi | (v >> 4)
        this.hi = -1
        if (v & 1) {
          const pos = this.at >= 64 ? 16 + this.at - 64 : this.at
          if ((this.at < 16 || this.at >= 64) && pos < 32)
            this.cells[pos] = n >= 32 && n < 127 ? String.fromCharCode(n) : ' '
          this.at++
        } else if (n & 128) this.at = n & 127
        else if (n === 1 || n === 2) {
          if (n === 1) this.cells.fill(' ')
          this.at = 0
        }
      }
    }
    this.prev = v
  }
}
export class Bus {
  private devices = new Map<string, Memory>()
  private tx: number[] = []
  duration = 0
  period = 10
  claimed = new Set<string>()
  // Ideal SDA and SCL timing. The API caller waits out the same interval.
  capture(out: EdgeCapture, target: Target, start: number, address: number, read: boolean, ok: boolean) {
    const data = gpio(this.sda, target),
      clock = gpio(this.scl, target)
    this.claimed = new Set([data, clock])
    const bytes = ok ? (read ? this.rx : this.tx) : []
    let us = start
    const tick = this.period
    out.record(data, us, 1)
    out.record(clock, us, 1)
    out.record(data, us + tick / 2, 0)
    us += tick
    function bit(n: number) {
      out.record(clock, us, 0)
      out.record(data, us + tick / 4, n ? 1 : 0)
      out.record(clock, us + tick / 2, 1)
      us += tick
    }
    const frame = [(address << 1) | Number(read), ...bytes]
    for (const [i, byte] of frame.entries()) {
      for (let j = 7; j >= 0; j--) bit((byte >> j) & 1)
      bit(Number(!ok || (read && i === frame.length - 1)))
    }
    bit(0)
    out.record(data, us, 1)
    this.duration = us - start + tick
  }
  private rx: number[] = []
  private sda: number
  private scl: number
  frame: BusFrame = { matrix: {}, log: [], lcd: {}, oled: {} }
  dirty = false
  constructor(t: Target) {
    this.sda = t === 'uno' ? 18 : 21
    this.scl = t === 'uno' ? 19 : 22
  }
  record(message: string) {
    this.dirty = true
    this.frame.log.push(message)
    if (this.frame.log.length > 64) this.frame.log.shift()
  }
  private routes(c: Circuit, pins: Pins) {
    const branches: string[][] = []
    for (const b of c.blocks ?? []) {
      if (
        !b.name.startsWith('TCA9548A') ||
        busStatus(b, pins, c.target ?? 'uno', this.sda, this.scl) !== 'Connected'
      )
        continue
      const mask = this.devices.get(b.id)?.instrument.mask ?? 0
      for (let k = 0; k < 8; k++)
        if (mask & (1 << k)) branches.push([terminal(b, 8 + 2 * k), terminal(b, 9 + 2 * k)])
    }
    return branches
  }
  private connected(b: Block, c: Circuit, pins: Pins, branches: string[][]) {
    const active = (branch?: string[]) =>
      busStatus(b, pins, c.target ?? 'uno', this.sda, this.scl, branch) === 'Connected'
    return active() || branches.some(active)
  }
  outputs(c: Circuit, pins: Pins) {
    const out: Record<string, number> = {}
    const branches = this.routes(c, pins)
    for (const b of c.blocks ?? []) {
      const m = this.devices.get(b.id)
      if (m && this.connected(b, c, pins, branches)) Object.assign(out, m.instrument.outputs(b, pins))
    }
    return out
  }
  access(kind: number, address: number, arg: number, us: number, c: Circuit, pins: Pins, rover?: Pose) {
    if (kind === 10) {
      this.sda = address
      this.scl = arg
      return 1
    }
    if (kind === 11) {
      this.tx = []
      return 0
    }
    if (kind === 12) {
      if (this.tx.length >= 128) return 0
      this.tx.push(arg & 255)
      return 1
    }
    if (kind === 15) return this.rx.length
    if (kind === 16) return this.rx.shift() ?? -1
    const read = kind === 14
    if (read) this.rx = []
    const branches = this.routes(c, pins)
    const list =
      c.blocks?.filter((b) => chip(b)?.address === address && this.connected(b, c, pins, branches)) ?? []
    const b = list[0]
    const trace = (result: string) =>
      this.record(
        (us / 1000).toFixed(1) + ' ms · I²C ' + (read ? 'R' : 'W') + ' 0x' + hex(address) + ' ' + result,
      )
    if (list.length !== 1) {
      trace(list.length ? 'Address conflict' : 'NACK')
      return read ? 0 : 2
    }
    const m = this.devices.get(b.id) ?? new Memory(b.name)
    this.devices.set(b.id, m)
    const value = b.input ?? chip(b)!.value ?? 0
    const data = m.data
    const word = (i: number, v: number) => {
      data[i] = v >> 8
      data[i + 1] = v
    }
    if (Object.hasOwn(climateChips, b.name)) {
      if (read) {
        this.rx = m.climate.read(us, Math.min(128, Math.max(0, arg | 0)))
        trace(this.rx.length ? this.rx.map(hex).join(' ') : 'No sample ready')
        return this.rx.length
      }
      const ok = !this.tx.length || m.climate.command(b.name, this.tx, us, value, parameter(b))
      trace(ok ? this.tx.map(hex).join(' ') || 'ACK' : 'Unsupported command')
      return ok ? 0 : 3
    }
    if (Object.hasOwn(instruments, b.name)) {
      const bytes = m.instrument.access(
        b,
        value,
        parameter(b),
        us,
        pins,
        this.tx,
        read ? Math.min(128, Math.max(0, arg | 0)) : undefined,
        (text) => {
          this.frame.lcd[b.id] = text
        },
      )
      if (read) this.rx = bytes ?? []
      trace(!bytes ? 'Unsupported command' : (read ? this.rx : this.tx).map(hex).join(' ') || 'ACK')
      return read ? this.rx.length : bytes ? 0 : 3
    }
    const eeprom = b.name.startsWith('Adafruit 24LC32')
    const oled = b.name.includes('OLED')
    if (read) {
      const count = Math.max(0, Math.min(128, arg | 0))
      if (b.name.startsWith('BH1750')) {
        word(0, Math.round(value * 1.2))
        m.at = 0
      } else if (b.name.startsWith('MPU6050')) {
        data[0x75] = 0x68
        const angle = (value * Math.PI) / 180
        const mounted = rover && !c.course?.manual ? rover : undefined
        const signed = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)))
        word(0x3b, signed(16384 * (Math.sin(angle) + (mounted?.acceleration ?? 0) / 9.81)))
        word(
          0x3d,
          signed((16384 * (mounted?.velocity ?? 0) * (mounted?.yawRate ?? 0) * Math.PI) / (180 * 981)),
        )
        word(0x47, signed(131 * (mounted?.yawRate ?? 0)))
        word(0x3f, Math.round(16384 * Math.cos(angle)))
        word(0x41, Math.round((25 - 36.53) * 340))
      } else if (b.name.startsWith('BMP280')) {
        data[0xd0] = 0x58
        // Synthetic calibration coefficients for the standard temperature formula.
        data.set([0x70, 0x6b, 0x43, 0x67, 0x18, 0xfc], 0x88)
        const adc = Math.round(440064 + value * 3180)
        word(0xfa, adc >> 4)
        data[0xfc] = adc << 4
      } else if (b.name.startsWith('DS')) {
        const seconds = Math.floor(us / 1e6)
        const bcd = (n: number) => Math.floor(n / 10) * 16 + (n % 10)
        data.set([
          bcd(seconds % 60),
          bcd(Math.floor(seconds / 60) % 60),
          bcd(Math.floor(seconds / 3600) % 24),
          1,
          1,
          1,
          0,
        ])
      }
      for (let i = 0; i < count; i++) {
        this.rx.push(data[m.at])
        m.at = (m.at + 1) % (eeprom ? 4096 : 256)
      }
      trace(this.rx.map(hex).join(' '))
      return count
    }
    const tx = this.tx
    trace(tx.length ? tx.map(hex).join(' ') : 'ACK')
    if (!tx.length) return 0
    if (b.name === '16x2 I2C LCD') {
      tx.forEach((v) => m.lcd(v))
      this.frame.lcd[b.id] = m.cells.slice(0, 16).join('') + '\n' + m.cells.slice(16).join('')
    } else if (oled) {
      for (const v of tx.slice(1)) {
        if (tx[0] & 64) {
          data[m.page * 128 + m.at] = v
          m.at = (m.at + 1) % 128
        } else if ((v & 248) === 176) m.page = v & 7
        else if (v < 16) m.at = (m.at & 112) | v
        else if (v < 32) m.at = ((v & 7) << 4) | (m.at & 15)
      }
      this.frame.oled[b.id] = data.slice(0, 1024)
    } else if (eeprom) {
      if (tx.length < 2) return 3
      m.at = (tx[0] * 256 + tx[1]) % 4096
      if (pins.read(terminal(b, 4)) !== 0 && typeof pins.read(terminal(b, 4)) === 'number') return 0
      for (const v of tx.slice(2)) {
        data[m.at] = v
        m.at = (m.at & ~31) | ((m.at + 1) & 31)
      }
    } else {
      m.at = tx[0]
      for (const v of tx.slice(1)) {
        data[m.at] = v
        m.at = (m.at + 1) % 256
      }
    }
    return 0
  }
}
