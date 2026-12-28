import { SignalHistory } from '../src/signals.ts'
import { decode } from '../src/decode.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { lightLab } from '../src/lightLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { createBlock } from '../src/blocks.ts'

for (const target of ['uno', 'esp32'] as const)
  test(target + ' compiled Wire sketch displays live light and loses ACK when SDA is removed', () => {
    const lab = lightLab(target)
    const { circuit: c } = readProject(encodeProject(lab))
    const hw = new Hardware(target, [], c)
    const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: lab.code,
      encoding: 'utf8',
    })
    const mod = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
    const env = {
      drive: hw.drive,
      sense: hw.sense,
      message: () => {},
      number: () => {},
      clock_us: () => hw.us,
      wait_us: (us: number) => hw.advance(us),
    }
    const ex = new WebAssembly.Instance(mod, { env }).exports as Record<string, () => void>
    ex.flux_setup()
    const captured = hw.capture.flush()
    const stream = decode(
      'I²C',
      captured[target === 'uno' ? 'A4' : 'IO21'].edges,
      captured[target === 'uno' ? 'A5' : 'IO22'].edges,
      0,
      hw.us,
    )
    assert.ok(stream.some((w) => w.text === '0x23 W ACK'))
    const history = new SignalHistory()
    const start = hw.us
    history.append(captured, start)
    ex.flux_loop()
    const burst = hw.capture.flush()
    const clk = burst[target === 'uno' ? 'A5' : 'IO22']
    assert.equal(clk.truncated, false)
    history.append(burst, hw.us)
    const frames = decode(
      'I²C',
      history.read(target === 'uno' ? 'A4' : 'IO21', hw.us).edges,
      history.read(target === 'uno' ? 'A5' : 'IO22', hw.us).edges,
      start,
      hw.us,
    )
    assert.equal(frames[0]?.text, '0x23 R ACK')
    assert.equal(frames.at(-1)?.text, '0x09 ACK')
    assert.match(hw.bus.frame.lcd.U2, /Ambient light   \n720 lx/)
    c.blocks![0].input = 1080
    hw.setCircuit(c)
    ex.flux_loop()
    assert.match(hw.bus.frame.lcd.U2, /1080 lx/)
    assert.equal(readProject(encodeProject({ ...lab, circuit: c })).circuit.blocks![0].input, 1080)
    const broken = { ...c, parts: c.parts.filter((p) => p.a !== 'U1:3') }
    hw.setCircuit(broken)
    ex.flux_loop()
    assert.match(hw.bus.frame.log.at(-1)!, /NACK/)
    c.blocks![0].input = 10000
    assert.throws(() => readProject(encodeProject({ ...lab, circuit: c })))
  })
test('I²C EEPROM page writes, MPU identity, OLED page pixels and address conflicts', () => {
  const c = lightLab('uno').circuit
  const hw = new Hardware('uno', [], c)
  function device(name: string) {
    c.blocks![0] = { ...createBlock(c, { name }), id: 'U1' }
    hw.setCircuit(c)
  }
  function send(address: number, ...bytes: number[]) {
    hw.sense(11, address, 0)
    bytes.forEach((b) => hw.sense(12, address, b))
    return hw.sense(13, address, 0)
  }
  function read(address: number) {
    assert.equal(hw.sense(14, address, 1), 1)
    return hw.sense(16, 0, 0)
  }
  device('Adafruit 24LC32 I2C EEPROM')
  send(0x50, 1, 0, 88)
  send(0x50, 1, 0)
  assert.equal(read(0x50), 88)
  device('MPU6050 Accelerometer + Gyroscope')
  send(0x68, 0x75)
  assert.equal(read(0x68), 0x68)
  c.blocks![1] = { ...createBlock(c, { name: 'DS1307 RTC' }), id: 'U2' }
  assert.equal(send(0x68), 2)
  device('OLED 128x64 I2C Monochrome Display VDD-GND')
  send(0x3c, 0, 0xb2, 3, 16)
  send(0x3c, 64, 170)
  assert.equal(hw.bus.frame.oled.U1[259], 170)
})
