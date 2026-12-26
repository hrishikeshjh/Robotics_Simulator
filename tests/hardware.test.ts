import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import {
  createDevice,
  required,
  sketch,
  gases,
  gpio,
  basics,
  type Model,
  type Target,
} from '../src/hardware.ts'
import { boardPins, evaluate, start } from '../src/circuit.ts'

function rig(target: Target, names: Model[]) {
  const used = new Set<string>()
  return names.map((name, i) => createDevice(name, target, used, i))
}
test('board dependencies include the DHT dependency and the right servo driver', () => {
  const devices = rig('esp32', ['DHT22', 'SG90', 'DHT11'])
  assert.deepEqual(required('esp32', devices), [
    'Adafruit Unified Sensor',
    'DHT sensor library',
    'ESP32Servo',
  ])
  assert.deepEqual(required('uno', devices), ['Adafruit Unified Sensor', 'DHT sensor library', 'Servo'])
  assert.deepEqual(required('esp32', rig('esp32', ['MQ-7', 'LM35', 'HC-SR04'])), [])
  assert.deepEqual(required('esp32', [], '#include <NewPing.h>'), ['NewPing'])
})
test('sonar requires a trigger and consumes one echo pulse per reading', () => {
  const devices = rig('esp32', ['HC-SR04'])
  const hw = new Hardware('esp32', devices)
  const [trig, echo] = devices[0].pins
  assert.equal(hw.sense(3, echo, 1), 0)
  for (const distance of [65, 10]) {
    devices[0].value = distance
    hw.drive(1, trig, 1)
    hw.advance(10)
    hw.drive(1, trig, 0)
    assert.equal(hw.sense(3, echo, 1), distance * 58)
    assert.equal(hw.sense(3, echo, 1), 0)
  }
})
test('DHT readings, analog temperature and gas channels react to inputs', () => {
  for (const board of ['esp32', 'uno'] as const) {
    for (const model of gases) {
      const devices = rig(board, [model, 'LM35', 'DHT22'])
      const [mq, temp, climate] = devices
      const hw = new Hardware(board, devices)
      mq.value = 100
      assert.equal(hw.sense(1, mq.pins[0], 0), board === 'esp32' ? 4095 : 1023)
      assert.equal(hw.sense(1, temp.pins[0], 0), board === 'esp32' ? 298 : 49)
      climate.value = 33.5
      climate.humidity = 86
      assert.equal(hw.sense(4, climate.pins[0], 22), 33.5)
      assert.equal(hw.sense(5, climate.pins[0], 22), 86)
      assert.ok(Number.isNaN(hw.sense(4, climate.pins[0], 11)))
    }
  }
})
test('motor dynamics obey servo travel, DC direction and load, and step angle', () => {
  const devices = rig('esp32', ['SG90', 'DC motor', '28BYJ-48'])
  const [servo, dc, stepper] = devices
  const hw = new Hardware('esp32', devices)
  hw.drive(3, servo.pins[0], 150)
  hw.drive(2, dc.pins[0], 255)
  hw.drive(4, stepper.pins[0], 360 / 2048)
  hw.advance(20000)
  assert.equal(hw.motion[servo.id], 100)
  assert.equal(hw.motion[stepper.id], 360 / 2048)
  assert.ok(hw.velocities[dc.id] > 0)
  hw.drive(1, dc.pins[1], 1)
  hw.advance(1000000)
  assert.ok(hw.velocities[dc.id] < -200)
  dc.value = 100
  hw.advance(1000000)
  assert.ok(Math.abs(hw.velocities[dc.id]) < 1)
  assert.equal(hw.motion[servo.id], 150)
})
test('ESP32 has 38 pins and 3.3 V high outputs, input-only outputs fail', () => {
  const hw = new Hardware('esp32', [])
  assert.equal(Object.keys(boardPins('esp32')).length, 38)
  assert.throws(() => hw.drive(1, 34, 1), /input only/)
  hw.drive(1, 23, 1)
  const parts = start.parts.map((p) => (p.a === 'A2' ? { ...p, a: 'IO23' } : p))
  assert.ok(Math.abs(evaluate(parts, hw.pins).currents.l1 - 3.8) < 0.01)
})
for (const board of ['esp32', 'uno'] as const)
  test(board + ' combined example maps unique pins and compiles to runnable WASM', () => {
    const devices = rig(board, ['HC-SR04', 'SG90', 'DHT22', 'DC motor', '28BYJ-48', 'MQ-2', 'LM35'])
    const ids = devices.flatMap((d) => d.pins.map((n) => gpio(n, board)))
    assert.equal(ids.length, new Set(ids).size)
    assert.ok(ids.every((id) => boardPins(board)[id]))
    const source = sketch(board, devices)
    const out = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
      input: source,
      encoding: 'utf8',
    })
    const module = new WebAssembly.Module(new Uint8Array(Buffer.from(out, 'base64')))
    assert.ok(WebAssembly.Module.exports(module).some((e) => e.name === 'flux_loop'))
    assert.ok(
      WebAssembly.Module.imports(module).every((i) =>
        ['sense', 'drive', 'wait_us', 'clock_us', 'message', 'number'].includes(i.name),
      ),
    )
  })

for (const board of ['esp32', 'uno'] as const) {
  test(board + ' basic modules support independent live inputs and three-channel PWM', () => {
    const devices = rig(board, [...basics])
    const [button, limit, knob, stick, line, light, rgb] = devices
    const hw = new Hardware(board, devices)
    const max = board === 'uno' ? 1023 : 4095
    for (const d of [button, limit, stick]) {
      const pin = d.pins.at(-1)!
      assert.equal(hw.sense(2, pin, 0), 1)
      d.pressed = true
      assert.equal(hw.sense(2, pin, 0), 0)
    }
    line.value = 49
    assert.equal(hw.sense(2, line.pins[0], 0), 0)
    line.value = 50
    assert.equal(hw.sense(2, line.pins[0], 0), 1)
    for (const d of [knob, stick, light]) {
      d.value = 100
      assert.equal(hw.sense(1, d.pins[0], 0), max)
      d.value = 0
      assert.equal(hw.sense(1, d.pins[0], 0), 0)
    }
    stick.axisY = 75
    assert.equal(hw.sense(1, stick.pins[1], 0), Math.round(max * 0.75))
    rgb.pins.forEach((pin, i) => hw.drive(2, pin, [12, 93, 255][i]))
    hw.advance(20000)
    assert.equal(hw.motion[rgb.id], 0x0c5dff)
    assert.deepEqual(required(board, devices), [])
    const pins = devices.flatMap((d) => d.pins)
    assert.equal(new Set(pins).size, pins.length)
    const out = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
      input: sketch(board, devices),
      encoding: 'utf8',
    })
    assert.ok(WebAssembly.validate(new Uint8Array(Buffer.from(out, 'base64'))))
  })
  test(board + ' generated example uses the chosen knob and stops the motor at the limit', () => {
    const devices = rig(board, ['Potentiometer', 'SG90', 'Limit switch', 'DC motor'])
    const source = sketch(board, devices)
    const pin = board === 'uno' ? 'A0' : '34'
    const scale = board === 'uno' ? 1023 : 4095
    assert.ok(source.includes('write(map(analogRead(' + pin + '), 0, ' + scale + ', 0, 180))'))
    assert.ok(
      source.includes(
        'digitalRead(' +
          devices[2].pins[0] +
          ') == LOW ? 0 : map(analogRead(' +
          pin +
          '), 0, ' +
          scale +
          ', 0, 255)',
      ),
    )
  })
}
