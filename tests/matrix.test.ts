import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { matrixLab } from '../src/matrixLab.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { decode } from '../src/decode.ts'
for (const target of ['uno', 'esp32'] as const)
  test(target + ' matrix receives SPI bytes through the wired latch', () => {
    const p = readProject(encodeProject(matrixLab(target)))
    const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const module = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
    const hw = new Hardware(target, [], p.circuit)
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
    const packet = hw.capture.flush()
    const bytes = decode(
      'SPI',
      packet[target === 'uno' ? 'D11' : 'IO23'].edges,
      packet[target === 'uno' ? 'D13' : 'IO18'].edges,
      0,
      hw.us,
    )
    assert.deepEqual(
      bytes.map((w) => w.text),
      ['0x0C', '0x01', '0x0B', '0x07', '0x09', '0x00'],
    )
    ex.flux_loop()
    assert.deepEqual([...hw.bus.frame.matrix.U1], [128, 1, 2, 4, 8, 16, 32, 64])
    hw.setCircuit({ ...p.circuit, parts: p.circuit.parts.slice(1) })
    ex.flux_loop()
    assert.deepEqual([...hw.bus.frame.matrix.U1], Array(8).fill(0))
  })
