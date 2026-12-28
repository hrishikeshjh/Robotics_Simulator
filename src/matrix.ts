import type { evaluate } from './circuit.ts'
import { terminal, type Block } from './blocks.ts'
export const matrixName = 'MAX7219 8x8 LED Matrix'
export class Matrix {
  private word = 0
  private bits = 0
  private enabled = false
  private test = false
  private limit = 0
  private rows = new Uint8Array(8)
  clock(b: Block, net: ReturnType<typeof evaluate>, pin: string) {
    if (b.pins.join(' ') !== 'VCC GND DIN CS CLK DOUT' || b.drive.some((v) => v !== null)) return
    const v = (i: number) => net.read(terminal(b, i))
    const linked = (i: number) => net.net(terminal(b, i)) === net.net(pin)
    const supply = v(0)
    if (typeof supply !== 'number' || supply < 4 || supply > 5.5 || v(1) !== 0) {
      this.enabled = false
      this.test = false
      this.bits = 0
      return new Uint8Array(8)
    }
    if (linked(4) && v(3) === 0) {
      const bit = v(2)
      if (typeof bit !== 'number') {
        this.bits = 0
        return
      }
      this.word = ((this.word << 1) | Number(bit >= 2)) & 65535
      this.bits++
    }
    if (!linked(3)) return
    const complete = this.bits === 16
    this.bits = 0
    if (!complete) return
    const command = (this.word >> 8) & 15,
      value = this.word & 255
    if (command === 0x0c) this.enabled = !!(value & 1)
    if (command === 0x0f) this.test = !!(value & 1)
    if (command === 0x0b) this.limit = value & 7
    if (command >= 1 && command <= 8) this.rows[command - 1] = value
    return this.rows.map((row, i) => (this.test ? 255 : this.enabled && i <= this.limit ? row : 0))
  }
}
