import test from 'node:test'
import assert from 'node:assert/strict'
import { roverLab } from '../src/rover.ts'
import { defaultPack, discharge, packVoltage, packChannels } from '../src/pack.ts'
import { encodeProject, readProject } from '../src/project.ts'
import { Hardware } from '../src/compat.ts'
import { measure } from '../src/meter.ts'

test('pack voltage, charge units, saved controls, validation and ideal legacy behavior', () => {
  const p = roverLab('uno')
  const c = p.circuit
  const load = { charge: 50, amps: 1 }
  assert.equal(packVoltage(c, load), 6)
  c.course!.pack = { resistance: 0.4, initial: 50, capacity: 1000 }
  assert.equal(packVoltage(c, load), 5)
  assert.equal(discharge(100, 1, 1800, 1000), 50)
  assert.equal(discharge(100, 1, 4000, 1000), 0)
  assert.equal(packVoltage(c, { ...load, charge: 0 }), 0)
  assert.deepEqual(readProject(encodeProject(p)), p)
  for (const patch of [{ capacity: -1 }, { resistance: 3 }, { initial: 101 }]) {
    c.course!.pack = { ...defaultPack(), ...patch }
    assert.throws(() => readProject(encodeProject(p)), /course/)
  }
})
for (const target of ['uno', 'esp32'] as const)
  test(
    target +
      ' loaded battery drives both the meter and rover, recovers at cutoff and respects source rewiring',
    () => {
      const c = roverLab(target).circuit
      const pins = target === 'uno' ? [4, 7, 8, 9, 10, 5, 6] : [23, 18, 19, 21, 22, 25, 26]
      function run(sag: boolean) {
        const lab = structuredClone(c)
        if (sag) lab.course!.pack = defaultPack()
        const hw = new Hardware(target, lab.devices!, lab)
        pins.forEach((pin, i) => hw.drive(1, pin, Number(i !== 2 && i !== 4)))
        for (let i = 0; i < 20; i++) hw.advance(10000)
        return { lab, hw }
      }
      const { lab, hw } = run(true)
      const s = hw.rover!
      const meter = () => measure(lab, hw, s)
      const v = packVoltage(lab, s)!
      assert.ok(s.amps > 0 && s.charge < 100 && v < 6)
      assert.equal(meter().read('U1:1'), v)
      assert.equal(meter().read('U4:1'), v)
      assert.ok(s.left < run(false).hw.rover!.left)
      assert.deepEqual(packChannels(lab, meter().net), [true, true])
      lab.blocks![1].state = 0
      hw.setCircuit(lab)
      const charge = s.charge
      hw.advance(100000)
      assert.equal(s.amps, 0)
      assert.equal(s.charge, charge)
      assert.ok(Number(meter().read('U1:1')) > v)
      assert.equal(meter().read('U3:1'), 'Floating')
      lab.blocks![1].state = 1
      lab.blocks![0].name = '5V DC Power Supply'
      lab.blocks![0].drive[0] = 5
      hw.setCircuit(lab)
      hw.advance(100000)
      assert.equal(meter().read('U4:1'), 5)
      assert.equal(s.charge, charge)
    },
  )
