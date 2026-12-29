import test from 'node:test'
import assert from 'node:assert/strict'
import { Climate, sensorWord } from '../src/climate.ts'
test('sensor reference word, conversion time and one-shot reads', () => {
  assert.deepEqual(sensorWord(0xbeef), [190, 239, 146])
  for (const s4 of [false, true]) {
    const dev = new Climate()
    const name = s4 ? 'SHT40' : 'SHT31'
    assert.equal(dev.command(name, [1], 0, 0, 0), false)
    assert.ok(dev.command(name, s4 ? [253] : [36, 0], 0, 24, 55))
    assert.deepEqual(dev.read(1000, 6), [])
    const bytes = dev.read(16000, 6)
    assert.equal(bytes.length, 6)
    assert.ok(Math.abs(-45 + (175 * (bytes[0] * 256 + bytes[1])) / 65535 - 24) < 0.01)
    assert.ok(Math.abs((s4 ? -6 : 0) + ((s4 ? 125 : 100) * (bytes[3] * 256 + bytes[4])) / 65535 - 55) < 0.01)
    assert.equal(dev.read(17000, 6).length, 0)
  }
})

import { Hardware } from '../src/compat.ts'
import { climateLab } from '../src/climateLab.ts'
import { execFileSync } from 'node:child_process'
import { readProject, encodeProject } from '../src/project.ts'
for (const target of ['uno', 'esp32'] as const)
  test(target + ' climate alarm crosses the configured threshold', () => {
    const p = readProject(encodeProject(climateLab(target)))
    const c = p.circuit,
      hw = new Hardware(target, [], c)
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
    ex.flux_loop()
    assert.match(hw.bus.frame.lcd.U2, /Humidity 55%.*\nNormal/)
    c.blocks![0].setting = 70
    hw.setCircuit(c)
    ex.flux_loop()
    assert.match(hw.bus.frame.lcd.U2, /Humidity 70%.*\nHIGH HUMIDITY/)
  })
