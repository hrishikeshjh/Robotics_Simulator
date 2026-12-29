import { test } from 'node:test'
import assert from 'node:assert/strict'
import { controllers, controllerType, profileKeys, mappedPin } from '../src/controllers.ts'
import { createBlock, terminal } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
test('profiles resolve physical header labels and reject unavailable pins', () => {
  for (const k of profileKeys) {
    const spec = controllers[k],
      b = createBlock(start, { name: spec.name })
    assert.equal(controllerType(b), k)
    assert.equal(
      mappedPin(b, k, spec.adc, true),
      terminal(
        b,
        b.pins.indexOf(
          k === 'pico' ? 'GP26' : spec.prefix === 'IO' && k !== 'nodemcu' ? 'IO' + spec.adc : 'A0',
        ),
      ),
    )
    assert.throws(() => mappedPin(b, k, spec.adc + spec.count, true))
    assert.throws(() => mappedPin(b, k, 110))
    if (k === 'mega') assert.equal(mappedPin(b, k, 69, true), terminal(b, b.pins.indexOf('A15')))
    if (k === 'nano') assert.throws(() => mappedPin(b, k, 20))
    b.pins[0] = 'custom'
    assert.equal(controllerType(b), undefined)
  }
})

import { readProject, encodeProject, clearBreadboard } from '../src/project.ts'
import { removeBlock } from '../src/blocks.ts'
test('a selected controller round trips and clears safely', () => {
  const b = createBlock(start, { name: controllers.pico.name })
  const p = { name: 'port', code: '', circuit: { ...start, blocks: [b], controller: b.id } }
  assert.equal(readProject(encodeProject(p)).circuit.controller, b.id)
  assert.equal(clearBreadboard(p).circuit.controller, undefined)
  assert.equal(removeBlock(p.circuit, b.id).controller, undefined)
  b.drive[0] = 5
  assert.throws(() => readProject(encodeProject(p)), /controller/)
})

import { Hardware } from '../src/compat.ts'
for (const k of profileKeys)
  test(k + ' writes reach physical module terminals with the correct rail', () => {
    const spec = controllers[k],
      b = createBlock(start, { name: spec.name })
    const c = { ...start, parts: [], controller: b.id, blocks: [b] }
    const hw = new Hardware('uno', [], c)
    hw.drive(1, spec.led, 1)
    assert.equal(hw.pins[mappedPin(b, k, spec.led)], spec.rail)
    hw.drive(2, spec.led, 128)
    assert.equal(hw.pins[mappedPin(b, k, spec.led)], spec.rail * (128 / 255))
    hw.drive(0, spec.led, 1)
    assert.equal(hw.pins[mappedPin(b, k, spec.led)], undefined)
  })

import { execFileSync } from 'node:child_process'
for (const k of profileKeys)
  test(k + ' Arduino constants map to the selected ADC header', () => {
    const input = 'void setup(){Serial.println(A0);} void loop(){}'
    const binary = execFileSync('bash', ['simulator/simulate.sh', k.toUpperCase()], {
      input,
      encoding: 'utf8',
    })
    let pin = -1
    const ex = new WebAssembly.Instance(
      new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64'))),
      { env: { number: (n: number) => (pin = n), message: () => {} } },
    ).exports as Record<string, () => void>
    ex.flux_setup()
    assert.equal(pin, controllers[k].adc)
  })

import { controllerLab } from '../src/controllerLab.ts'
import { solveBench } from '../src/blockSignals.ts'
for (const key of profileKeys)
  test(key + ' compiles ADC Blink and changes the LED with a live dial', () => {
    const p = readProject(encodeProject(controllerLab(key, 'uno')))
    const c = p.circuit,
      hw = new Hardware('uno', [], c)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', key.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const counts: number[] = [],
      currents: number[] = []
    const ex = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))), {
      env: {
        drive: hw.drive,
        sense: hw.sense,
        clock_us: () => hw.us,
        wait_us: (n: number) => {
          hw.advance(n)
          currents.push(solveBench(c, hw.pins).currents.l1 ?? 0)
        },
        number: (n: number) => counts.push(n),
        message: () => {},
      },
    }).exports as Record<string, () => void>
    ex.flux_setup()
    for (const value of [0, 50, 100]) {
      c.blocks![1].state = value
      hw.setCircuit(c)
      ex.flux_loop()
    }
    assert.deepEqual(counts, [0, 80, 512, 465, 1023, 850])
    assert.ok(currents[0] > 0)
    assert.equal(currents[1], 0)
  })
