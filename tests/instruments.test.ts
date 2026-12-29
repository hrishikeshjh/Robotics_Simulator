import test from 'node:test'
import assert from 'node:assert/strict'
import { instruments } from '../src/instruments.ts'
import { createBlock } from '../src/blocks.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { Hardware } from '../src/compat.ts'

function fixture(prefix: string) {
  const name = Object.keys(instruments).find((n) => n.startsWith(prefix))!
  const addr = instruments[name as keyof typeof instruments].address
  const c: Circuit = { ...start, parts: [], blocks: [] }
  const b = createBlock(c, { name })
  c.blocks!.push(b)
  const link = (i: number, to: string) => {
    c.parts.push({ ...start.parts[0], id: 'wire' + i, a: 'U1:' + (i + 1), b: to })
  }
  link(0, '3V3')
  link(b.pins.indexOf('GND'), 'GND1')
  link(b.pins.indexOf('SDA'), 'A4')
  link(b.pins.indexOf('SCL'), 'A5')
  const hw = new Hardware('uno', [], c)
  const send = (bytes: number[], address = addr) => {
    hw.sense(11, address, 0)
    for (const x of bytes) hw.sense(12, address, x)
    return hw.sense(13, address, 0)
  }
  const read = (count: number, address = addr) =>
    Array.from({ length: hw.sense(14, address, count) }, () => hw.sense(16, address, 0))
  return { send, read, b, c, hw, link }
}
for (const name of Object.keys(instruments))
  test(name + ' requires power and shared bus', () => {
    const { send, c, hw } = fixture(name)
    assert.equal(send([]), 0)
    c.parts.shift()
    hw.setCircuit(c)
    assert.equal(send([]), 2)
  })
test('raw measurements, register pointers, thermal frames and device identities', () => {
  for (const [name, cmd, bytes] of [
    ['VL53', [0x1e], [1, 194]],
    ['BME', [0xd0], [0x60]],
    ['BMP180', [0xd0], [0x55]],
    ['MAX30102', [255], [0x15]],
    ['Grove Digital', [0x88], [244, 1]],
    ['Grove Gesture', [0x43], [1]],
    ['Grove AMG', [128], [88, 0]],
    ['SparkFun', [4, 0], [8, 153]],
    ['MLX90614', [7], [97, 60]],
  ] as const) {
    const { send, read } = fixture(name)
    assert.equal(send([...cmd]), 0)
    assert.deepEqual(read(bytes.length), [...bytes], name)
  }
})
test('conversion delays and CO₂ data readiness', () => {
  const a = fixture('AHT20')
  a.send([0xac, 0x33, 0])
  assert.deepEqual(a.read(6), [128])
  a.hw.advance(80000)
  assert.equal(a.read(6).length, 6)
  const s = fixture('SCD41')
  s.send([0x21, 0xb1])
  assert.equal(s.send([0xec, 5]), 3)
  s.hw.advance(5000000)
  assert.equal(s.send([0xec, 5]), 0)
  assert.deepEqual(s.read(9).slice(0, 2), [2, 188])
})
test('ADC samples a physical terminal and LED backpack shows the addressed digit', () => {
  const a = fixture('ADS')
  a.link(6, 'D5')
  a.hw.drive(2, 5, 51)
  a.send([1, 0xc3, 0x83])
  a.send([0])
  assert.deepEqual(a.read(2), [31, 64])
  const b = fixture('Adafruit')
  b.send([0, 63, 0, 6, 0, 2, 0, 91, 0, 79])
  assert.equal(b.hw.bus.frame.lcd.U1, '01:23')
})
test('I/O expanders drive and release outputs, servo channels honor the duty registers', () => {
  for (const prefix of ['PCF8574', 'PCF8575']) {
    const { send, hw, read } = fixture(prefix)
    send(prefix.endsWith('5') ? [254, 255] : [254])
    assert.equal(hw.pins['U1:9'], 0)
    assert.equal(read(1)[0], 254)
    send(prefix.endsWith('5') ? [255, 255] : [255])
    assert.equal(hw.pins['U1:9'], undefined)
  }
  const m = fixture('MCP')
  m.send([0, 254])
  m.send([18, 1])
  assert.equal(m.hw.pins['U1:11'], 3.3)
  const p = fixture('PCA')
  p.link(5, 'GND2')
  p.hw.setCircuit(p.c)
  p.send([6, 0, 0, 0, 8])
  assert.equal(p.hw.pins['U1:7'], 1.65)
})
test('multiplexer isolates a downstream range sensor until channel zero is selected', () => {
  const { send, read, c, hw } = fixture('TCA')
  const b = createBlock(c, { name: 'VL53L0X' })
  c.blocks!.push(b)
  ;['5V', 'GND2', 'U1:9', 'U1:10'].forEach((pin, i) =>
    c.parts.push({ ...start.parts[0], id: 'x' + i, a: 'U2:' + (i + 1), b: pin }),
  )
  hw.setCircuit(c)
  assert.equal(send([0x1e], 0x29), 2)
  send([1])
  assert.equal(send([0x1e], 0x29), 0)
  assert.deepEqual(read(2, 0x29), [1, 194])
  send([0])
  assert.equal(send([0x1e], 0x29), 2)
})
