import test from 'node:test'
import assert from 'node:assert/strict'
import { createBlock } from '../src/blocks.ts'
import { solveBench } from '../src/blockSignals.ts'
import { start, type Circuit } from '../src/circuit.ts'
import { Hardware } from '../src/compat.ts'
import { electrical } from '../src/benchExtras.ts'
import { driverLab } from '../src/driverLab.ts'
import { stepperReady, advanceStepper } from '../src/stepper.ts'
function moduleWith(prefix: string, links: string[] = []) {
  const b = createBlock(start, { name: Object.keys(electrical).find((n) => n.startsWith(prefix))! })
  const c: Circuit = {
    ...start,
    blocks: [b],
    parts: links.map((a, i) => ({ ...start.parts[0], id: 'wire' + i, a, b: 'U1:' + (i + 1) })),
  }
  return { c, b }
}
test('USB rails and solder links respond to controls and release when disconnected', () => {
  const { b, c } = moduleWith('Soldered')
  b.setting = 5
  const m = solveBench(c, {})
  assert.equal(m.net('U1:1'), m.net('U1:2'))
  assert.notEqual(m.net('U1:3'), m.net('U1:4'))
  assert.equal(m.net('U1:5'), m.net('U1:6'))
  for (const name of ['Micro USB', 'USB-C']) {
    const { b, c } = moduleWith(name)
    b.state = 1
    const m = solveBench(c, {})
    assert.equal(m.read('U1:1'), 5)
    assert.equal(m.read('U1:' + b.pins.length), 0)
    b.state = 0
    assert.equal(solveBench(c, {}).read('U1:1'), 'Floating')
  }
})
test('gray sequence, amplifier saturation and power translation reach the actual output nets', () => {
  const { b, c } = moduleWith('Rotary', ['D2', 'D3', 'D4', '5V', 'GND1'])
  assert.deepEqual(
    [0, 1, 2, 3].map((n) => {
      b.setting = n
      const m = solveBench(c, {})
      return [m.read('D2'), m.read('D3')]
    }),
    [
      [0, 0],
      [5, 0],
      [5, 5],
      [0, 5],
    ],
  )
  const amp = moduleWith('PAM', ['5V', 'GND1', 'D2', 'D3'])
  assert.equal(solveBench(amp.c, { D2: 4 }).read('U1:5'), 5)
  assert.equal(solveBench(amp.c, { D2: 4 }).read('U1:6'), 0)
  const shift = moduleWith('Logic', ['3V3', '5V', 'GND1', 'D2'])
  assert.equal(solveBench(shift.c, { D2: 3.3 }).read('U1:8'), 5)
  const power = moduleWith('MB102', ['D2', 'GND1'])
  assert.equal(solveBench(power.c, { D2: 9 }).read('U1:4'), 3.3)
  assert.equal(solveBench(power.c, { D2: 3 }).read('U1:4'), 'Floating')
})
test('servo angle follows a wired pulse, and the TB6600 checks common cathodes and windings', () => {
  const { c } = moduleWith('Servo', ['D9', '5V', 'GND1'])
  const hw = new Hardware('uno', [], c)
  hw.drive(3, 9, 65)
  assert.equal(hw.bus.frame.lcd.U1, '65° commanded')
  const x = driverLab('uno').circuit
  const tb = createBlock({ ...x, blocks: [x.blocks![0]] }, { name: 'TB6600 Stepper Motor Driver' })
  x.blocks![1] = tb
  x.parts = ['D2', 'a3', 'D3', 'b3', 'D4', 'c3', 'U3:1', 'U3:2', 'U3:3', 'U3:4', 'U1:1', 'd3'].map(
    (a, i) => ({ ...start.parts[0], a, b: 'U2:' + (i + 1), id: 'l' + i }),
  )
  x.parts.push(
    { ...start.parts[0], a: 'GND1', b: 'e3' },
    { ...start.parts[0], id: 'g2', a: 'U1:2', b: 'GND2' },
  )
  const meter = solveBench(x, { D2: 5, D3: 5, D4: 0 })
  assert.equal(stepperReady(tb, x, meter), 'Ready')
  assert.equal(advanceStepper(tb, x, meter, 'D2'), 1)
  assert.equal(advanceStepper(tb, x, solveBench(x, { D2: 5, D3: 5, D4: 5 }), 'D2'), 0)
})
