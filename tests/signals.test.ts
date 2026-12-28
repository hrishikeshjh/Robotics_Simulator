import { measure } from '../src/meter.ts'
import { createDevice, gpio } from '../src/hardware.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { machine } from '../src/avr.ts'
import { Hardware, runModel } from '../src/compat.ts'
import { pulseLab } from '../src/pulseLab.ts'
import { encodeProject, readProject } from '../src/project.ts'
import {
  EdgeCapture,
  SignalHistory,
  levelAt,
  pulseStats,
  HISTORY_LIMIT,
  FRAME_LIMIT,
  type Packet,
} from '../src/signals.ts'

test('compiled Uno PWM captures both timer rates inside a single display frame', () => {
  const hex = execFileSync('bash', ['compile.sh'], {
    input: 'void setup(){analogWrite(9,64);analogWrite(5,128);} void loop(){ delay(1000); }',
    encoding: 'utf8',
    timeout: 55000,
  })
  const uno = machine(hex)
  const frame = uno.step(20)
  for (const [pin, period, high] of [
    ['D9', 2040, 512],
    ['D5', 1024, 512],
  ] as const) {
    const { edges } = frame.signals[pin]
    assert.ok(edges.length > 15)
    const stats = pulseStats(edges, frame.ms * 1000)!
    assert.ok(Math.abs(stats.period - period) < 1)
    assert.ok(Math.abs(stats.high - high) < 1)
    assert.ok(Math.abs(stats.duty - (high * 100) / period) < 0.1)
  }
})
test('capture preserves the latest edges and flags overflow without bridging a gap', () => {
  const input = new EdgeCapture()
  const history = new SignalHistory()
  input.record('D4', 0, 1)
  input.record('D5', 0, 0)
  history.append(input.flush(), 0)
  for (let i = 1; i <= FRAME_LIMIT + 5; i++) input.record('D5', i, i % 2 ? 1 : 0)
  const packet = input.flush()
  assert.equal(packet.D5.truncated, true)
  assert.equal(packet.D5.edges.length, FRAME_LIMIT)
  assert.equal(packet.D5.edges[0].us, 6)
  history.append(packet, 3000)
  assert.equal(history.read('D5', 3000).clipped, true)
  assert.equal(history.read('D5', 3000).availableFrom, 6)
  assert.equal(levelAt(history.read('D5', 3000).edges, 2), null)
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < FRAME_LIMIT; j++) input.record('D5', 3001 + i * FRAME_LIMIT + j, j % 2 ? 1 : 0)
    history.append(input.flush(), 3001 + (i + 1) * FRAME_LIMIT)
  }
  assert.equal(history.read('D5', 30000).edges.length, HISTORY_LIMIT)
  history.append({}, 6e6)
  assert.equal(history.read('D5', 6e6).edges.length, 1)
  assert.equal(levelAt(history.read('D4', 6e6).edges, 6e6), 1)
  history.clear()
  assert.deepEqual(history.read('D4', 0).edges, [])
})
test('static outputs, disabled PWM and released pins never produce stale pulse measurements', () => {
  const hw = new Hardware('esp32', [])
  const history = new SignalHistory()
  hw.drive(2, 18, 128)
  hw.advance(10000)
  history.append(hw.capture.flush(), hw.us)
  hw.drive(2, 18, 255)
  hw.drive(2, 21, 0)
  hw.advance(15000)
  history.append(hw.capture.flush(), hw.us)
  for (const pin of ['IO18', 'IO21']) {
    const { edges } = history.read(pin, hw.us)
    assert.equal(levelAt(edges, hw.us), pin === 'IO18' ? 1 : 0)
    assert.equal(pulseStats(edges, hw.us), undefined)
  }
  hw.drive(0, 18, 1)
  hw.advance(1000)
  assert.deepEqual(hw.capture.flush().IO18.edges, [{ us: 25000, level: null }])
})
for (const target of ['uno', 'esp32'] as const)
  test(
    target + ' editable pulse lab captures PWM and 1.5 ms servo pulses across worker batches',
    async () => {
      const project = pulseLab(target)
      assert.deepEqual(readProject(encodeProject(project)), project)
      const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
        encoding: 'utf8',
        input: project.code,
      })
      const hw = new Hardware(target, project.circuit.devices!)
      const history = new SignalHistory()
      const done = new Error('complete')
      await assert.rejects(
        runModel(
          binary,
          hw,
          () => false,
          (data) => {
            const frame = data as { signals: Packet; ms: number }
            history.append(frame.signals, frame.ms * 1000)
            if (frame.ms >= 100) throw done
          },
        ),
        (e) => e === done,
      )
      const pwm = pulseStats(history.read(target === 'uno' ? 'D5' : 'IO18', hw.us).edges, hw.us)!
      const servo = pulseStats(history.read(target === 'uno' ? 'D9' : 'IO19', hw.us).edges, hw.us)!
      assert.equal(pwm.period, target === 'uno' ? 1024 : 1000)
      assert.ok(Math.abs(pwm.duty - (128 * 100) / 255) < 0.001)
      assert.equal(servo.period, 20000)
      assert.equal(servo.high, 1500)
      assert.equal(servo.duty, 7.5)
      assert.equal(servo.hz, 50)
    },
  )

test('one SG90 on a different control pin gets an actionable warning', () => {
  const { circuit } = pulseLab('esp32')
  const sample = { pins: {}, modes: { IO21: 'Servo' as const } }
  const bad = measure(circuit, sample)
  assert.equal(bad.faults[0].pin, 'IO19')
  assert.match(bad.warning, /IO21.*IO19/)
  assert.equal(measure(circuit, { pins: {}, modes: { IO19: 'Servo' } }).warning, '')
})
test('logic analyzer follows button and line sensor transitions on the virtual clock', () => {
  const used = new Set<string>()
  const button = createDevice('Pushbutton', 'uno', used, 0)
  const sensor = createDevice('IR line sensor', 'uno', used, 1)
  const hw = new Hardware('uno', [button, sensor])
  hw.advance(2300)
  button.pressed = true
  sensor.value = 0
  hw.advance(1000)
  const packet = hw.capture.flush()
  for (const d of [button, sensor])
    assert.deepEqual(packet[gpio(d.pins[0], 'uno')].edges, [
      { us: 0, level: 1 },
      { us: 2300, level: 0 },
    ])
})
test('API digital pulses keep sub-millisecond loop periods', async () => {
  const binary = execFileSync('bash', ['simulator/simulate.sh', 'ESP32'], {
    encoding: 'utf8',
    input: `
void setup(){ pinMode(18,OUTPUT); }
void loop(){
 digitalWrite(18,HIGH); delayMicroseconds(50);
 digitalWrite(18,LOW); delayMicroseconds(150);
}`,
  })
  const hw = new Hardware('esp32', [])
  const stop = new Error('stop')
  await assert.rejects(
    runModel(
      binary,
      hw,
      () => false,
      (data) => {
        const packet = (data as { signals: Packet }).signals
        const stats = pulseStats(packet.IO18.edges, hw.us)!
        assert.equal(stats.period, 200)
        assert.equal(stats.high, 50)
        throw stop
      },
    ),
    (e) => e === stop,
  )
})
