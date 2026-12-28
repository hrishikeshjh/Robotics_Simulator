import { roverLab } from '../src/rover.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suggest } from '../src/assist.ts'
import { lightLab } from '../src/lightLab.ts'
import { pulseLab } from '../src/pulseLab.ts'
import { solveBench } from '../src/blockSignals.ts'
import { busStatus } from '../src/bus.ts'
import { encodeProject, readProject } from '../src/project.ts'

for (const t of ['uno', 'esp32'] as const)
  test(t + ' wiring preview is reversible, idempotent and respects occupied sockets', () => {
    const p = lightLab(t)
    p.circuit.parts = []
    const next = suggest(p.circuit, p.code)
    assert.equal(next.steps.length, 12)
    assert.equal(p.circuit.parts.length, 0)
    const c = readProject(encodeProject({ ...p, circuit: next.circuit })).circuit
    const net = solveBench(c, {})
    for (const b of c.blocks!) assert.equal(busStatus(b, net, t), 'Connected')
    assert.equal(suggest(c, p.code).steps.length, 0)
    c.parts = c.parts.filter((w) => w.a !== 'U1:1')
    c.parts.push({ ...c.parts[0], id: 'occupied', a: 'U1:1', b: 'GND2' })
    assert.match(suggest(c, p.code).warnings.join(' '), /manual routing/)
  })
test('pin inference ignores comments and skips ambiguous or occupied assignments', () => {
  const p = pulseLab('uno')
  assert.equal(suggest(p.circuit, '// a.attach(8);').steps.length, 0)
  assert.equal(suggest(p.circuit, 'a.attach(5);').steps.length, 0)
  assert.equal(suggest(p.circuit, 'a.attach(8);b.attach(7);').steps.length, 0)
  const next = suggest(p.circuit, 'a.attach(8);')
  assert.equal(next.circuit.devices![0].pins[0], 8)
  assert.equal(p.circuit.devices![0].pins[0], 9)
})
for (const target of ['uno', 'esp32'] as const)
  test(target + ' rover repairs named sensor leads without swapping left and right', () => {
    const p = roverLab(target)
    const original = structuredClone(p.circuit)
    p.circuit.devices![1].pins[0] = target === 'uno' ? 16 : 18
    const next = suggest(p.circuit, p.code)
    assert.equal(next.steps.length, 1)
    assert.deepEqual(next.circuit, original)
    assert.notDeepEqual(p.circuit, original)
    assert.equal(suggest(original, p.code).steps.length, 0)
    const occupied = suggest(original, p.code.replace(/irL = \d+/, target === 'uno' ? 'irL = 5' : 'irL = 25'))
    assert.equal(occupied.steps.length, 0)
    assert.match(occupied.warnings.join(), /cannot use/)
    const duplicate = suggest(p.circuit, p.code + '\nconst int irL = 12;')
    assert.equal(duplicate.steps.length, 0)
    assert.match(duplicate.warnings.join(), /ambiguous/)
  })
