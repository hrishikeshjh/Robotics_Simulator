import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { instrumentExamples } from '../src/instrumentLab.ts'
for (const [name, make] of instrumentExamples)
  test(name + ' can be opened and sampled on both workspaces', () => {
    for (const target of ['uno', 'esp32'] as const) {
      const p = readProject(encodeProject(make(target)))
      const hw = new Hardware(target, [], p.circuit)
      const wasm = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
        input: p.code,
        encoding: 'utf8',
      })
      const bytes: number[] = []
      const ex = new WebAssembly.Instance(
        new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))),
        {
          env: {
            drive: hw.drive,
            sense: hw.sense,
            clock_us: () => hw.us,
            wait_us: (n: number) => hw.advance(n),
            number: (n: number) => bytes.push(n),
            message: () => {},
          },
        },
      ).exports as Record<string, () => void>
      ex.flux_setup()
      ex.flux_loop()
      assert.doesNotMatch(hw.bus.frame.log.join(' '), /NACK|conflict|Unsupported/)
      if (name.startsWith('Adafruit')) assert.equal(hw.bus.frame.lcd.U1, '01:23')
      else assert.ok(bytes.length > 0)
    }
  })
