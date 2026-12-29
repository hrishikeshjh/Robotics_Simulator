import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { driverLab } from '../src/driverLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { Hardware } from '../src/compat.ts'
for (const target of ['esp32', 'uno'] as const)
  test(target + ' A4988 turns 90°, reverses, then stops on a broken coil', () => {
    const p = readProject(encodeProject(driverLab(target)))
    const hw = new Hardware(target, [], p.circuit)
    const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const module = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
    const env = {
      drive: hw.drive,
      sense: hw.sense,
      message: () => {},
      number: () => {},
      wait_us: (n: number) => hw.advance(n),
      clock_us: () => hw.us,
    }
    const ex = new WebAssembly.Instance(module, { env }).exports as Record<string, () => void>
    ex.flux_setup()
    ex.flux_loop()
    assert.equal(hw.steps.U2, 50)
    ex.flux_loop()
    assert.equal(hw.steps.U2, 0)
    hw.setCircuit({ ...p.circuit, parts: p.circuit.parts.slice(0, -1) })
    ex.flux_loop()
    assert.equal(hw.steps.U2, 0)
    hw.setCircuit({ ...p.circuit, parts: p.circuit.parts.filter((p) => p.b !== 'U2:1') })
    ex.flux_loop()
    assert.equal(hw.steps.U2, 0)
    for (const model of ['TMC2208', 'TMC2209']) {
      const variant = structuredClone(p.circuit)
      variant.blocks![1].name = model + ' Stepper Motor Driver'
      hw.setCircuit(variant)
      ex.flux_loop()
      assert.equal(Math.abs(hw.steps.U2), 6.25, model + ' should take 50 eighth steps')
      ex.flux_loop()
      assert.equal(hw.steps.U2, 0)
    }
  })
