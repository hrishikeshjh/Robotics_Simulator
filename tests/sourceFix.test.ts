import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sourceEdits, applyEdit } from '../src/sourceFix.ts'
import { suggest } from '../src/assist.ts'
import { exercise } from '../src/lessons.ts'
import { pulseLab } from '../src/pulseLab.ts'
import { createDevice } from '../src/hardware.ts'
import type { Circuit } from '../src/circuit.ts'
function fixes(c: Circuit, code: string) {
  return sourceEdits(c, suggest(c, code).circuit, code)
}
for (const board of ['uno', 'esp32'] as const)
  test(board + ' rover fixes reference a specific lead and preserve the other constant', () => {
    const { circuit, code } = exercise('repair', board)
    const [edit] = fixes(circuit, code)
    assert.equal(edit.device, 'line-left')
    assert.equal(
      edit.after,
      board === 'uno' ? 'const int irL = 16, irR = 15;' : 'const int irL = 27, irR = 33;',
    )
    const corrected = applyEdit(code, edit)
    assert.equal(fixes(circuit, corrected).length, 0)
    assert.equal(circuit.devices![1].pins[0], board === 'uno' ? 16 : 27)
    assert.equal(applyEdit('user edit\n' + code, edit), 'user edit\n' + code)
  })
test('servo edits retain comments, strings, CRLF and UTF-16 positions and skip ambiguous cases', () => {
  const { circuit } = pulseLab('uno')
  const code = '// a.attach(1);\r\n/* 🛠 */ a.attach(8, 600, 2400); // HI\r\nSerial.print("a.attach(3)");'
  const [edit] = fixes(circuit, code)
  assert.equal(edit.line, 2)
  assert.equal(applyEdit(code, edit), code.replace('attach(8', 'attach(9'))
  for (const s of [
    'a.attach(8);b.attach(8);',
    'a.attach(8);b.attach(7);',
    '#if 0\na.attach(8);\n#endif',
    '// a.attach(8);',
    'a.attach(5);',
    'a.attach(PIN);',
  ])
    assert.deepEqual(fixes(circuit, s), [])
})
test('DHT suggestions require an exact model and a unique literal', () => {
  const { circuit } = pulseLab('uno')
  const d = createDevice('DHT22', 'uno', new Set(), 0)
  d.pins = [4]
  circuit.devices = [d]
  const code = 'DHT probe(8, DHT22);'
  assert.equal(fixes(circuit, code)[0].after, 'DHT probe(4, DHT22);')
  assert.equal(fixes(circuit, 'DHT probe(8, DHT11);').length, 0)
})
