import assert from 'node:assert/strict'
import test from 'node:test'
import { createBlock } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
import { litSegments, displayTypes } from '../src/segments.ts'
for (const [name, { bars, digits }] of displayTypes) {
  test(name + ' uses differential voltage and rejects floating leads or modified pinouts', () => {
    const b = createBlock(start, { name })
    const levels: unknown[] = b.pins.map(() => 'Floating')
    const read = (i: number) => levels[i]
    levels[0] = 5
    const last = bars ? bars : 8 + digits - 1
    assert.equal(litSegments(b, read)!.flat().some(Boolean), false)
    levels[last] = 3.3
    assert.equal(litSegments(b, read)!.flat().some(Boolean), false)
    levels[last] = 0
    const cells = litSegments(b, read)!
    assert.equal(cells.flat().filter(Boolean).length, 1)
    assert.equal(cells.at(-1)![0], true)
    b.pins.reverse()
    assert.equal(litSegments(b, read), undefined)
  })
}

import { digitLab } from '../src/digitLab.ts'
import { Hardware } from '../src/compat.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { execFileSync } from 'node:child_process'
import { solveBench } from '../src/blockSignals.ts'
for (const target of ['uno', 'esp32'] as const)
  test(target + ' counter drives each segment through its own series resistor', () => {
    const p = readProject(encodeProject(digitLab(target)))
    const hw = new Hardware(target, [], p.circuit)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const ex = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))), {
      env: {
        drive: hw.drive,
        sense: hw.sense,
        clock_us: () => hw.us,
        wait_us: (n: number) => hw.advance(n),
        number: () => {},
        message: () => {},
      },
    }).exports as Record<string, () => void>
    ex.flux_setup()
    for (const expected of [
      'ABCDEF',
      'BC',
      'ABDEG',
      'ABCDG',
      'BCFG',
      'ACDFG',
      'ACDEFG',
      'ABC',
      'ABCDEFG',
      'ABCDFG',
      'ABCDEF',
    ]) {
      ex.flux_loop()
      const m = solveBench(p.circuit, hw.pins)
      const segments = litSegments(p.circuit.blocks![0], (i) => m.read('U1:' + (i + 1)))![0]
      assert.equal(segments.flatMap((on, i) => (on ? ['ABCDEFG.'.charAt(i)] : [])).join(''), expected)
    }
  })
