import { sensorWord } from './climate.ts'
import type { Block } from './blocks.ts'
import type { evaluate } from './circuit.ts'
const control = (address: number, label: string, min: number, max: number, value: number) => ({
  address,
  label,
  min,
  max,
  value,
})
export const instruments = {
  'ADS1115 16-Bit ADC Module': { address: 0x48 },
  'AHT20 Sensor (Adafruit AHT20)': control(0x38, 'Temperature · °C', -40, 85, 24),
  'BME280 Sensor Module (GY-BME280, 3.3 V)': control(0x76, 'Temperature · °C', -40, 85, 22),
  BMP180: control(0x77, 'Temperature · °C', -40, 85, 20),
  'Grove AMG8833 Thermal Sensor': control(0x69, 'Center · °C', 0, 80, 35),
  'Grove Digital Light Sensor': control(0x29, 'Light · lx', 0, 30000, 500),
  'Grove Gesture Sensor': control(0x73, 'Gesture flag', 0, 255, 1),
  MAX30102: control(0x57, 'Pulse · bpm', 30, 200, 72),
  'MLX90614 IR Thermometer (GY-906)': control(0x5a, 'Object · °C', -40, 380, 36),
  'SCD41 CO2 Sensor (Adafruit SCD-41)': control(0x62, 'CO₂ · ppm', 400, 5000, 700),
  'SparkFun IR Array Breakout - MLX90640 (Qwiic, 110°)': control(0x33, 'Center · °C', 0, 200, 42),
  VL53L0X: control(0x29, 'Range · mm', 30, 2000, 450),
  'Adafruit 0.56 inch 7-segment LED Backpack': { address: 0x70 },
  'MCP23017 I/O Expander': { address: 0x20 },
  'PCF8574 I/O Expander': { address: 0x20 },
  'PCF8575 I/O Expander': { address: 0x20 },
  'PCA9685 16-Channel PWM Servo Driver': { address: 0x40 },
  'TCA9548A I2C Multiplexer': { address: 0x70 },
}
type Net = ReturnType<typeof evaluate>
export function busPins(b: Block) {
  const i = b.pins.indexOf('SDA')
  return [b.pins.indexOf('GND'), i, i + 1]
}
const pair = (n: number) => [(n >> 8) & 255, n & 255]
export class Instrument {
  private data = new Uint8Array(4096)
  private ptr = 0
  private cfg = 0x8583
  private ready = 0
  private sample: number[] = []
  private latch = 65535
  private output = false
  constructor(name: string) {
    if (name.startsWith('MCP')) this.data[0] = this.data[1] = 255
  }
  access(
    b: Block,
    v: number,
    rh: number,
    us: number,
    net: Net,
    tx: number[],
    count: number | undefined,
    display: (text: string) => void,
  ) {
    const n = b.name,
      d = this.data,
      read = count !== undefined
    const pin = (i: number) => b.id + ':' + (i + 1)
    const voltage = (i: number) => net.read(pin(i))
    const level = (i: number) => {
      const u = voltage(i)
      return typeof u === 'number' ? Number(u >= 2) : 0
    }
    const from = (i: number, size: number) =>
      Array.from({ length: size }, (_, k) => level(i + k)).reduceRight((a, b) => a * 2 + b, 0)
    const take = (a: number[]) => a.slice(0, count)
    if (!read && !tx.length) return []
    if (n.startsWith('PCF')) {
      const size = n.startsWith('PCF8575') ? 2 : 1
      if (read) {
        const values = Array.from({ length: size * 8 }, (_, i) =>
          Number(!!(this.latch & (1 << i)) && voltage(8 + i) !== 0),
        )
        const bits = values.reduceRight((a, b) => a * 2 + b, 0)
        return take([bits & 255, bits >> 8].slice(0, size))
      }
      if (tx.length !== size) return
      this.latch = tx[0] | (tx[1] << 8)
      this.output = true
      return []
    }
    if (n.startsWith('TCA')) {
      if (read) return take([this.mask])
      if (tx.length !== 1) return
      this.mask = tx[0]
      return []
    }
    if (n.startsWith('ADS')) {
      if (!read) {
        this.ptr = tx[0]
        if (this.ptr === 1 && tx.length === 3) this.cfg = tx[1] * 256 + tx[2]
        return []
      }
      if (this.ptr === 1) return take(pair(this.cfg))
      const mux = (this.cfg >> 12) & 7
      const [i, j] = [
        [0, 1],
        [0, 3],
        [1, 3],
        [2, 3],
        [0, -1],
        [1, -1],
        [2, -1],
        [3, -1],
      ][mux]
      const a = voltage(i + 6),
        z = j < 0 ? 0 : voltage(j + 6)
      if (typeof a !== 'number' || typeof z !== 'number') return []
      const range = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256][(this.cfg >> 9) & 7]
      return take(pair(Math.min(32767, Math.max(-32768, Math.round(((a - z) * 32768) / range)))))
    }
    if (n.startsWith('AHT20')) {
      if (read) return us < this.ready ? take([0x80]) : take(this.sample)
      if (tx[0] === 0x71) {
        this.sample = [0x18]
        return []
      }
      if (tx[0] !== 0xac) return
      const r = Math.min(1048575, Math.round((rh * 1048576) / 100)),
        t = Math.round(((v + 50) * 1048576) / 200)
      this.sample = [0x18, r >> 12, (r >> 4) & 255, ((r & 15) << 4) | (t >> 16), ...pair(t)]
      this.ready = us + 80000
      return []
    }
    if (n.startsWith('SCD41')) {
      if (read) return take(this.sample)
      const cmd = tx[0] * 256 + tx[1]
      if (cmd === 0x21b1) this.ready = us + 5000000
      else if (cmd === 0x3f86) this.ready = 0
      else if (cmd === 0xe4b8) this.sample = sensorWord(Number(this.ready > 0 && us >= this.ready))
      else if (cmd === 0xec05 && this.ready && us >= this.ready) {
        this.sample = [...sensorWord(v), ...sensorWord((69 * 65535) / 175), ...sensorWord((rh * 65535) / 100)]
        this.ready = us + 5000000
      } else return
      return []
    }
    if (!read) {
      if (n.startsWith('SparkFun IR')) {
        if (tx.length !== 2) return
        this.ptr = 2 * (tx[0] * 256 + tx[1] - 0x400)
        return []
      }
      this.ptr = tx[0]
      for (const x of tx.slice(1)) d[this.ptr++ & 255] = x
      if (n.startsWith('Adafruit')) {
        const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
        display(
          [0, 2, 6, 8]
            .map((i) => {
              const a = digits.indexOf(d[i] & 127)
              return (a < 0 ? ' ' : String(a)) + (d[i] & 128 ? '.' : '') + (i === 2 && d[4] & 2 ? ':' : '')
            })
            .join(''),
        )
      }
      if (n.startsWith('MCP') || n.startsWith('PCA')) this.output = true
      return []
    }
    if (n.startsWith('MLX90614'))
      return take(pair(Math.round(((this.ptr === 6 ? 24 : v) + 273.15) * 50)).reverse())
    if (n.startsWith('Grove AMG') || n.startsWith('SparkFun IR')) {
      const small = n.startsWith('Grove'),
        w = small ? 8 : 32,
        h = small ? 8 : 24
      for (let i = 0; i < w * h; i++) {
        const radius = (((i % w) + 0.5) / w - 0.5) ** 2 + ((Math.floor(i / w) + 0.5) / h - 0.5) ** 2
        const pixels = pair(Math.round((22 + (v - 22) * Math.exp(-16 * radius)) * (small ? 4 : 100)))
        d.set(small ? pixels.reverse() : pixels, (small ? 128 : 0) + 2 * i)
      }
    } else if (n.startsWith('Grove Digital')) {
      d.set(pair(v).reverse(), 0x88)
      d.set(pair(v).reverse(), 0x8c)
    } else if (n.startsWith('Grove Gesture')) {
      d[0x43] = v
      d[0x44] = 0
    } else if (n === 'MAX30102') {
      d[255] = 0x15
      const wave = Math.sin((2 * Math.PI * v * us) / 60000000)
      const bytes = (a: number) => [a >> 16, ...pair(a)]
      d.set([...bytes(Math.round(90000 + 5000 * wave)), ...bytes(Math.round(115000 + 9000 * wave))], 7)
    } else if (n === 'VL53L0X') {
      d[0xc0] = 0xee
      d[0x13] = 7
      d.set(pair(v), 0x1e)
    } else if (n.startsWith('BME280')) {
      d[0xd0] = 0x60
      d.set([0x70, 0x6b, 0x43, 0x67, 0x18, 0xfc], 0x88)
      const raw = Math.round(440064 + v * 3180)
      d.set([...pair(raw >> 4), (raw << 4) & 255, ...pair((rh * 65535) / 100)], 0xfa)
    } else if (n === 'BMP180') {
      d[0xd0] = 0x55
      // Synthetic temperature calibration with MC=0, AC5=32767 and AC6=20000.
      d.set([127, 255, 78, 32], 0xb2)
      d.set([0, 0, 0, 1], 0xbc)
      d.set(pair(20000 + Math.round(v * 16)), 0xf6)
    } else if (n.startsWith('MCP')) {
      for (let i = 0; i < 2; i++) d[0x12 + i] = (d[0x12 + i] & ~d[i]) | (from(10 + 8 * i, 8) & d[i])
    }
    return Array.from({ length: count! }, () => d[this.ptr++] ?? 0)
  }
  mask = 0
  outputs(b: Block, net: Net) {
    const out: Record<string, number> = {}
    if (!this.output) return out
    const v = net.read(b.id + ':1')
    if (typeof v !== 'number') return out
    const put = (i: number, x: number) => (out[b.id + ':' + (i + 1)] = x)
    if (b.name.startsWith('PCF')) {
      for (let i = 0; i < b.pins.length - 8; i++) if (!(this.latch & (1 << i))) put(i + 8, 0)
    } else if (b.name.startsWith('MCP')) {
      for (let i = 0; i < 16; i++) {
        const bit = 1 << (i % 8),
          k = i >> 3
        if (!(this.data[k] & bit)) put(i + 10, this.data[18 + k] & bit ? v : 0)
      }
    } else if (b.name.startsWith('PCA') && net.read(b.id + ':6') === 0) {
      for (let i = 0; i < 16; i++) {
        const k = 6 + i * 4
        const on = this.data[k] + 256 * this.data[k + 1],
          off = this.data[k + 2] + 256 * this.data[k + 3]
        put(i + 6, v * (off & 4096 ? 0 : on & 4096 ? 1 : ((off - on + 4096) % 4096) / 4096))
      }
    }
    return out
  }
}
