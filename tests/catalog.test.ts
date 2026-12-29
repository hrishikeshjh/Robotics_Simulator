import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { benchModel, fromPath, normalizePart, referenceKey, validPath } from '../src/inventory.ts'
import { start } from '../src/circuit.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { createDevice, gpio, models, ntcOhms, signalNames, sketch, switches } from '../src/hardware.ts'
import { logicModels, pinout, packagePin, type Logic } from '../src/logic.ts'
import { Hardware } from '../src/compat.ts'
import { measure } from '../src/meter.ts'

const lines = (file: string) =>
  readFileSync(new URL('../src/' + file + '.txt', import.meta.url), 'utf8')
    .trim()
    .split('\n')
const entries = lines('parts-inventory')
const paths = lines('component-paths')
test('stable picker inventory and documentation URLs stay distinct from runnable models', () => {
  assert.equal(new Set(entries).size, 247)
  assert.equal(entries.length, 247)
  assert.ok(paths.length >= 14131)
  assert.ok(paths.every((p) => validPath.test(p)))
  assert.equal(new Set(paths.map((p) => referenceKey(fromPath(p)))).size, paths.length)
  assert.equal(normalizePart('HC-SR04'), normalizePart('hc sr04'))
  assert.equal(benchModel({ name: 'ESP32-S3' }), undefined)
  assert.equal(benchModel({ name: '74HC165 Shift Register' }), undefined)
  const mapped = entries.map((name) => benchModel({ name })).filter((m) => m !== undefined)
  assert.equal(mapped.length, 33)
  assert.ok(mapped.every((m) => models.includes(m)))
  assert.ok(logicModels.every((m) => mapped.includes(m)))
  assert.equal(benchModel(fromPath(paths.find((p) => p.endsWith('/74hc00'))!)), undefined)
})

test('legacy planned quantities survive project round trips without conflating duplicate slugs or changing circuits', () => {
  const duplicates = paths.filter((p) => p.endsWith('/esp32')).map(fromPath)
  assert.ok(duplicates.length >= 2)
  const a = [{ ...duplicates[0], quantity: 2 }]
  const planned = [...a, { ...duplicates[1], quantity: 1 }, { name: 'Raspberry Pi Pico', quantity: 1 }]
  const project = { name: 'Inventory', circuit: start, code: '', planned }
  assert.deepEqual(readProject(encodeProject(project)), project)
  for (const invalid of [
    [...a, ...a],
    [{ ...a[0], quantity: -1 }],
    [{ ...a[0], path: '../../bad' }],
    [{ ...a[0], name: 'wrong model' }],
    null,
  ])
    assert.throws(() => readProject(JSON.stringify({ ...project, planned: invalid })))
})

const tables: Record<Logic, [string, number[]]> = {
  '74HC00': ['1110', [3, 6, 8, 11]],
  '74HC02': ['1000', [1, 4, 10, 13]],
  '74HC04': ['10', [2, 4, 6, 8, 10, 12]],
  '74HC08': ['0001', [3, 6, 8, 11]],
  '74HC11': ['00000001', [12, 6, 8]],
  '74HC32': ['0111', [3, 6, 8, 11]],
  '74HC86': ['0110', [3, 6, 8, 11]],
  CD4001: ['1000', [3, 4, 10, 11]],
  CD4011: ['1110', [3, 4, 10, 11]],
  CD4081: ['0001', [3, 4, 10, 11]],
}
for (const board of ['uno', 'esp32'] as const) {
  const rail = board === 'uno' ? 5 : 3.3
  test(board + ' · every DIP gate, package pin, logic row, probe level and output contention', () => {
    for (const name of logicModels) {
      const d = createDevice(name, board, new Set(), 0)
      const hw = new Hardware(board, [d])
      const { gates } = pinout(name)
      const [rows, outputs] = tables[name]
      assert.deepEqual(
        gates.map((g) => packagePin(g.output)),
        outputs,
      )
      assert.equal(new Set(d.pins).size, 12)
      assert.equal(new Set(signalNames(name)).size, 12)
      assert.throws(() => hw.sense(2, d.pins[gates[0].output], 0), /Undefined logic/)
      for (const { inputs, output } of gates) {
        const y = d.pins[output]
        for (let i = 0; i < rows.length; i++) {
          inputs.forEach((n, bit) => hw.drive(1, d.pins[n], (i >> bit) & 1))
          hw.advance(10)
          assert.equal(hw.sense(2, y, 0), Number(rows[i]), name)
          const meter = measure({ ...start, parts: [], devices: [d], target: board }, hw)
          assert.equal(meter.describe(gpio(y, board)).value, rail * Number(rows[i]))
        }
        const packet = hw.capture.flush()
        assert.ok(packet[gpio(y, board)].edges.length >= 2)
      }
      assert.throws(() => hw.drive(1, d.pins[gates[0].output], 0), /conflicts/)
    }
  })
  test(board + ' · contacts, NC trip, NTC divider, generic ADC and probe track live controls', () => {
    const used = new Set<string>()
    const devices = [...switches, 'NTC 10K 3950', 'Analog sensor'].map((name, i) =>
      createDevice(name as (typeof models)[number], board, used, i),
    )
    const hw = new Hardware(board, devices)
    const measurePin = (pin: number) =>
      measure({ ...start, target: board, parts: [], devices }, hw).describe(gpio(pin, board)).value
    for (const d of devices.slice(0, 4)) {
      for (const pressed of [false, true]) {
        d.pressed = pressed
        const high = d.model === 'Emergency stop NC' ? pressed : !pressed
        hw.advance(50)
        assert.equal(hw.sense(2, d.pins[0], 0), Number(high))
        assert.equal(measurePin(d.pins[0]), high ? rail : 0)
      }
    }
    const [ntc, input] = devices.slice(4),
      max = board === 'uno' ? 1023 : 4095
    assert.equal(ntcOhms(25), 10000)
    assert.equal(measurePin(ntc.pins[0]), rail / 2)
    assert.equal(hw.sense(1, ntc.pins[0], 0), Math.round(max / 2))
    ntc.value = 50
    assert.ok(Math.abs(ntcOhms(50) - 3588) < 1)
    assert.equal(hw.sense(1, ntc.pins[0], 0), Math.round((max * 3588) / 13588))
    input.value = 75
    assert.equal(hw.sense(1, input.pins[0], 0), Math.round(max * 0.75))
    assert.equal(measurePin(input.pins[0]), rail * 0.75)
    const circuit = { ...start, target: board, parts: [], devices }
    assert.deepEqual(readProject(encodeProject({ name: 'Sensors', circuit, code: '' })).circuit, circuit)
  })
  test(board + ' · generated logic sketch cycles all eight rows even with other modules', () => {
    const used = new Set<string>()
    const devices = (['74HC11', 'NTC 10K 3950', 'Emergency stop NC', 'Analog sensor'] as const).map(
      (name, i) => createDevice(name, board, used, i),
    )
    const hw = new Hardware(board, devices)
    const binary = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
      input: sketch(board, devices),
      encoding: 'utf8',
    })
    const module = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
    const env = {
      drive: hw.drive,
      sense: hw.sense,
      message: () => {},
      number: () => {},
      wait_us: (dt: number) => hw.advance(dt),
      clock_us: () => hw.us,
    }
    const ex = new WebAssembly.Instance(module, { env }).exports as Record<string, () => void>
    ex.__wasm_call_ctors()
    ex.flux_setup()
    for (let i = 0; i < 9; i++) {
      ex.flux_loop()
      for (const { output } of pinout('74HC11').gates)
        assert.equal(hw.sense(2, devices[0].pins[output], 0), Number(i === 7))
    }
  })
}

import { profiles } from '../src/profiles.ts'
import { behavior } from '../src/behavior.ts'
test('catalog behavior descriptions distinguish active models and generic I/O with the same name', () => {
  const modules = entries.filter((n) => profiles.get(n)?.startsWith('io '))
  assert.equal(modules.length, 118)
  assert.equal(modules.filter((name) => behavior({ name })).length, 118)
  for (const name of modules) assert.equal(behavior({ name, path: paths[0] }), undefined)
  assert.match(behavior({ name: 'Raspberry Pi Pico' })!, /Controller/)
  assert.match(behavior({ name: 'BTS7960 Motor Driver (IBT-2)' })!, /PWM/)
  assert.match(behavior({ name: 'TMC2209 Stepper Motor Driver' })!, /STEP/)
  assert.match(behavior({ name: 'ESP32-S3' })!, /Controller/)
})
