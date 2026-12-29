import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { Hardware } from '../src/compat.ts'
import { portLab } from '../src/portLab.ts'
import { ports } from '../src/ports.ts'
import { encodeProject, readProject } from '../src/project.ts'
for (const [name, spec] of Object.entries(ports))
  test(name + ' wired example executes on both boards and detects a broken connection', () => {
    for (const board of ['uno', 'esp32'] as const) {
      const p = readProject(encodeProject(portLab(name, board)))
      const c = p.circuit,
        b = c.blocks![0]
      const hw = new Hardware(board, [], c)
      const wasm = execFileSync('bash', ['simulator/simulate.sh', board.toUpperCase()], {
        input: p.code,
        encoding: 'utf8',
      })
      const samples: number[] = []
      let message = ''
      const instance = new WebAssembly.Instance(
        new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))),
        {
          env: {
            drive: hw.drive,
            sense: hw.sense,
            clock_us: () => hw.us,
            wait_us: (n: number) => hw.advance(n),
            number: (n: number) => samples.push(n),
            message: (ptr: number) => {
              const mem = new Uint8Array((instance.exports.memory as WebAssembly.Memory).buffer)
              message += new TextDecoder().decode(mem.slice(ptr, mem.indexOf(0, ptr)))
            },
          },
        },
      )
      const ex = instance.exports as Record<string, () => void>
      ex.__wasm_call_ctors()
      ex.flux_setup()
      ex.flux_loop()
      assert.doesNotMatch(message, /Check power/)
      if (spec.kind === 'gps') {
        assert.deepEqual(samples, [37, -122])
        ex.flux_loop()
        assert.ok(samples[3] > -122)
      } else if (spec.kind === 'winding') {
        assert.ok(samples[0] > 0)
        assert.equal(samples[1], 3.3)
      } else if (spec.kind === 'sensor') {
        assert.equal(samples[0], spec.initial)
        b.setting = spec.max
        hw.setCircuit(c)
        ex.flux_loop()
        assert.equal(samples[1], spec.max)
      } else if (spec.kind === 'radio') {
        b.state = 1
        hw.setCircuit(c)
        ex.flux_loop()
        assert.equal(hw.ports.frames[b.id].text, 'P')
      } else if (['text', 'digits'].includes(spec.kind))
        assert.match(hw.ports.frames[b.id].text!, /0123|SIMTRONIX/)
      else {
        const frame = hw.ports.frames[b.id].pixels!
        assert.equal(frame.length, spec.width! * spec.height!)
        assert.ok(frame.some(Boolean))
      }
      c.parts.pop()
      hw.setCircuit(c)
      ex.flux_loop()
      assert.match(message, /Check power/)
    }
  })

test('setup bindings survive sensor updates and are released on a missing return', () => {
  const c = portLab('DS18B20', 'uno').circuit
  const hw = new Hardware('uno', [], c)
  hw.sense(20, 0, 0)
  hw.sense(21, 2, 0)
  const handle = hw.sense(22, 0, 0)
  assert.equal(handle, 0)
  c.blocks![0].setting = 33
  hw.setCircuit(c)
  assert.equal(hw.sense(23, handle, 0), 33)
  c.parts.shift()
  hw.setCircuit(c)
  assert.ok(Number.isNaN(hw.sense(23, handle, 0)))
})
