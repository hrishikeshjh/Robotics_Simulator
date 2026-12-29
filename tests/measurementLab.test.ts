import { measurementLab } from '../src/measurementLab.ts'
import { Hardware } from '../src/compat.ts'
import { encodeProject, readProject } from '../src/project.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
for (const target of ['uno', 'esp32'] as const)
  test(target + ' measurement project exercises articulated motion, slip, contact, sag and recovery', () => {
    const p = readProject(encodeProject(measurementLab(target))),
      c = p.circuit
    const hw = new Hardware(target, c.devices!, c)
    const wasm = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
      input: p.code,
      encoding: 'utf8',
    })
    const trace: { us: number; volts: number; force: number; slip: number; angle: number }[] = []
    const ex = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))), {
      env: {
        drive: hw.drive,
        sense: hw.sense,
        clock_us: () => hw.us,
        number: () => {},
        message: () => {},
        wait_us: (n: number) => {
          while (n > 0) {
            const step = Math.min(n, 20000)
            hw.advance(step)
            n -= step
            const r = hw.rover!
            trace.push({
              us: hw.us,
              volts: r.voltage,
              force: r.contactForce,
              slip: r.slip,
              angle: r.angles.scanner,
            })
          }
        },
      },
    }).exports as Record<string, () => void>
    ex.__wasm_call_ctors()
    ex.flux_setup()
    assert.ok(trace.some((s) => s.angle === 60))
    assert.equal(trace.at(-1)!.angle, 90)
    assert.ok(trace.some((s) => s.force > 0 && s.slip > 0 && s.volts < trace.at(-1)!.volts))
    assert.ok(trace.some((s) => s.us < 500000 && s.force === 0))
    assert.equal(trace.at(-1)!.force, 0)
  })
