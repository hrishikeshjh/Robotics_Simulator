import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readProject, encodeProject } from '../src/project.ts'
import { lightLab } from '../src/lightLab.ts'
import { Hardware } from '../src/compat.ts'
test('ESP32 projects preserve both programs and reject invalid language metadata', () => {
  const p = lightLab('esp32')
  p.language = 'python'
  p.python = 'print(45)'
  assert.deepEqual(readProject(encodeProject(p)), p)
  assert.throws(() => readProject(encodeProject({ ...p, python: undefined })))
  assert.throws(() => readProject(encodeProject({ ...p, circuit: lightLab('uno').circuit })))
})
test('MicroPython Pin, ADC, PWM and cooperative delay bridge into ESP32 hardware', async () => {
  const port = '@micropython/micropython-webassembly-pyscript'
  const { loadMicroPython } = await import(port)
  const hw = new Hardware('esp32', [])
  const mp = await loadMicroPython()
  mp.registerJsModule('_hw', {
    drive: hw.drive,
    sleep: async (ms: number) => hw.advance(ms * 1000),
    sense: (kind: number, pin: number) => hw.sense(kind ? 1 : 2, pin, 0),
  })
  mp.FS.writeFile('/machine.py', readFileSync(new URL('../simulator/machine.py', import.meta.url), 'utf8'))
  await mp.runPythonAsync(
    'from machine import Pin, PWM, ADC, sleep_ms\np=Pin(23,Pin.OUT)\np.on()\nassert p.value()==1\nPWM(Pin(25),duty=512)\nawait sleep_ms(25)\nassert ADC(36).read()==0',
  )
  assert.equal(hw.us, 25000)
  assert.equal(hw.pins.IO23, 3.3)
  assert.ok(Math.abs(hw.pins.IO25 - 1.65) < 0.01)
})
