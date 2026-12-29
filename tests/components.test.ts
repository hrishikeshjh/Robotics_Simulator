import test from 'node:test'
import assert from 'node:assert/strict'
import { referenceComponents, verifyComponent, componentName, componentPins } from '../src/components.ts'
test('all package vectors are independently checked and code fields are forbidden', () => {
  for (const c of referenceComponents) {
    assert.ok(verifyComponent(c))
    for (const i of c.rows.keys()) {
      const bad = structuredClone(c)
      bad.rows[i] ^= 1
      assert.equal(verifyComponent(bad), false)
    }
    for (const patch of [
      { rows: [] },
      { schema: 2 },
      { version: 'latest' },
      { script: 'noop' },
      { model: 'constructor' },
    ])
      assert.equal(verifyComponent({ ...c, ...patch }), false)
  }
})

import { createBlock } from '../src/blocks.ts'
import { start } from '../src/circuit.ts'
import { readProject, encodeProject } from '../src/project.ts'
test('a component survives uninstall and altered pin order cannot change behavior', () => {
  for (const component of referenceComponents) {
    const b = createBlock(start, { name: componentName(component), component })
    const p = { name: 'Component', code: '', circuit: { ...start, blocks: [b] } }
    assert.deepEqual(readProject(encodeProject(p)).circuit.blocks![0].pins, componentPins(component))
    b.pins.reverse()
    assert.throws(() => readProject(encodeProject(p)))
  }
})

import { solveBench } from '../src/blockSignals.ts'
test('wired half adder drives sum and carry on both voltage rails', () => {
  const component = referenceComponents[0]
  const b = createBlock(start, { name: componentName(component), component })
  for (const v of [3.3, 5]) {
    const parts = [v === 5 ? '5V' : '3V3', 'GND1', 'D2', 'D3'].map((a, i) => ({
      a,
      b: 'U1:' + (i + 1),
      id: 'w' + i,
      kind: 'wire' as const,
      color: '#332211',
      ohms: 0,
    }))
    const c = { ...start, parts, blocks: [b] }
    for (const n of [0, 1, 2, 3]) {
      const net = solveBench(c, { D2: n & 1 ? v : 0, D3: n & 2 ? v : 0 })
      assert.equal(net.read('U1:5'), n === 1 || n === 2 ? v : 0)
      assert.equal(net.read('U1:6'), n === 3 ? v : 0)
    }
    assert.equal(typeof solveBench(c, { D2: v }).read('U1:5'), 'string')
  }
})

import { changeInstall, installed } from '../src/componentStore.ts'
test('installs are versioned, bounded and reverified when read', () => {
  let data = ''
  const store = {
    getItem: () => data,
    setItem: (_: string, s: string) => {
      data = s
    },
  }
  const c = referenceComponents[0]
  changeInstall(c, true, store)
  assert.throws(() => changeInstall(c, true, store), /Remove/)
  changeInstall({ ...c, version: '2.0.0' }, true, store)
  assert.equal(installed(store).length, 2)
  assert.equal(changeInstall(c, false, store).length, 1)
  data = JSON.stringify([{ ...c, rows: [0, 0, 0, 0] }, c, c])
  assert.deepEqual(installed(store), [c])
})

import { adderLab } from '../src/adderLab.ts'
import { Hardware } from '../src/compat.ts'
import { execFileSync } from 'node:child_process'
for (const target of ['uno', 'esp32'] as const)
  test(target + ' reads all eight packaged full-adder rows through firmware', () => {
    const p = readProject(encodeProject(adderLab(target)))
    const hw = new Hardware(target, [], p.circuit)
    const out: number[] = []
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
        number: (n: number) => out.push(n),
        message: () => {},
      },
    }).exports as Record<string, () => void>
    ex.flux_setup()
    ex.flux_loop()
    assert.deepEqual(out, [0, 0, 1, 1, 2, 1, 3, 2, 4, 1, 5, 2, 6, 2, 7, 3])
  })
