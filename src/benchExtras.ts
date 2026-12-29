import type { Block } from './blocks.ts'
import { defaultModel, parameter } from './electronics.ts'
import type { evaluate } from './circuit.ts'
export const electrical: Record<string, string> = {
  'Soldered board': 'Solder mask · Bit 0 joins pads 1–2, bit 1 joins 3–4, through bit 7 for 15–16.',
  'Grove - Electromagnet': 'Electromagnet · Drive SIG high with VCC and ground connected.',
  'Logic Level Converter': 'Logic translator · Drive either side of a channel. Use LV, HV and common ground.',
  'MB102 Breadboard Power Supply':
    'Power supply · 6.5–12 V input, shared return. Ideal 5 V and 3.3 V outputs.',
  'Micro USB Breakout Board (5-pin)': 'USB power · Attach a simulated 5 V source. Data pins are passive.',
  'USB-C Breakout Board (4-pin)': 'USB power · Attach a simulated 5 V source. No power negotiation.',
  'PAM8403 2 x 3 W Amplifier Module (Volume Knob)':
    'Stereo amplifier · Ideal differential voltage with midpoint bias and clipping. No audio playback.',
  'Rotary Encoder Knob with Push Button':
    'Quadrature · CLK and DT follow the dial. SW is active low. Rover encoders use the drivetrain.',
  Servo: 'Servo · Connect PWM, VCC and GND. Use Servo.write to set the angle.',
}
type Net = ReturnType<typeof evaluate>
export function electricalOutputs(b: Block, net: Net, rover = false) {
  const out: Record<string, number> = {}
  if (!Object.hasOwn(electrical, b.name) || !defaultModel(b)) return out
  const p = (i: number) => b.id + ':' + (i + 1)
  const read = (i: number) => net.read(p(i))
  const put = (i: number, v: number) => (out[p(i)] = v)
  const gnd = b.pins.indexOf('GND')
  if (net.net(p(gnd)) !== net.net('GND') || read(gnd) !== 0) return out
  const v = read(0)
  if (b.name.startsWith('Rotary')) {
    const power = read(3)
    if (rover && ['U6', 'U7'].includes(b.id)) return out
    if (typeof power === 'number' && power >= 2.7 && power <= 5.5) {
      const gray = [0, 1, 3, 2][Math.trunc(parameter(b)) % 4]
      put(0, gray & 1 ? power : 0)
      put(1, gray & 2 ? power : 0)
      put(2, b.state ? 0 : power)
    }
  } else if (typeof v === 'number') {
    if (b.name.startsWith('MB102') && v >= 6.5 && v <= 12) {
      put(2, 5)
      put(3, 3.3)
    }
    if (b.name.startsWith('Logic Level')) {
      const high = read(1)
      if (typeof high === 'number' && high > v && v >= 1 && high <= 5.5)
        for (let i = 3; i < 7; i++) {
          const a = read(i),
            d = read(i + 4)
          if (typeof a === 'number' && d === 'Floating') put(i + 4, a >= v * 0.6 ? high : 0)
          if (typeof d === 'number' && a === 'Floating') put(i, d >= high * 0.6 ? v : 0)
        }
    }
    if (b.name.startsWith('PAM8403') && v >= 2.5 && v <= 5.5)
      for (let i = 0; i < 2; i++) {
        const x = read(2 + i)
        if (typeof x !== 'number') continue
        const y = Math.min(v, Math.max(0, v / 2 + ((x - v / 2) * parameter(b)) / 10))
        put(4 + i * 2, y)
        put(5 + i * 2, v - y)
      }
  }
  return out
}
