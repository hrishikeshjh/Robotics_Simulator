import { applyEdit, sourceEdits } from './sourceFix.ts'
import { gpio, type Target } from './hardware.ts'
import type { Project } from './project.ts'
import type { BusFrame } from './bus.ts'
import { roverLab, timedCourse, type Pose } from './rover.ts'
import { defaultPack, packVoltage } from './pack.ts'
import { driverLab } from './driverLab.ts'
import { lightLab } from './lightLab.ts'
import { connectivity } from './circuit.ts'
import { copper } from './blocks.ts'
import { connect } from './wires.ts'

export const lessons = {
  light: {
    title: 'Recover the light meter',
    topic: 'I²C',
    steps: [
      'Run the light meter with SDA disconnected. Look for a missing acknowledgement in the I²C log.',
      'Open Check circuit and apply the proposed SDA jumper.',
      'Run again. The LCD should show a light reading in lux.',
    ],
  },
  coil: {
    title: 'Restore a missing winding',
    topic: 'Stepper',
    steps: [
      'Run the sketch. Watch the driver while the first 50 pulses arrive with A1 disconnected.',
      'Reconnect driver U2 A1 to motor U3 A1. Use the jumper below or wire it by hand.',
      'Run again and watch for the first 90° turn.',
    ],
  },
  repair: {
    title: 'Find a misplaced sensor lead',
    topic: 'Wiring',
    steps: [
      'Open Check circuit. Compare irL with the actual left sensor lead and apply the correction.',
      'Run the repaired rover until both line sensors have detected the track together.',
      'Stop and undo the circuit change. Confirm the original lead returns.',
    ],
  },
  sonar: {
    title: 'Measure a wall at an angle',
    topic: 'Sonar',
    steps: [
      'Run with motor power off. Read the distance to the wall.',
      'In Course settings, move the wall to −20 cm. Watch the range fall.',
      'Set Sonar angle to 45°. The beam should pass the end of the wall.',
    ],
  },
  load: {
    title: 'Compare wheel encoders',
    topic: 'Motion',
    steps: [
      'Run on the straight track until both encoders count ten ticks.',
      'Set Left wheel drag to 40% in Course settings. Compare left and right wheel speeds.',
      'Watch the right wheel accumulate more ticks than the left.',
    ],
  },
  battery: {
    title: 'Measure battery sag',
    topic: 'Power',
    steps: [
      'Run the rover under load. The simulated pack should drop below its 6 V rating.',
      'Switch Motor power off while running. Watch the voltage recover.',
      'Switch power back on and check the voltage under load again.',
    ],
  },
  coast: {
    title: 'Coast down a ramp',
    topic: 'Physics',
    steps: [
      'Turn motor power on, set Ramp height to 4 cm in Course settings, then run towards the crest.',
      'Switch off Motor power while moving over the ramp. If you miss it, reset and try again.',
      'Leave power off until travel increases by at least 2 cm without motor current.',
    ],
  },
  tune: {
    title: 'Tune the line follower',
    topic: 'PID',
    steps: [
      'Run the timed course to a clean finish. Record the time.',
      'Stop and change the steering gain in the sketch from kp = 65 to kp = 60.',
      'Run the same course again. Compare the two clean finishes.',
    ],
  },
}
export type LessonId = keyof typeof lessons
export type Progress = { id: LessonId; results: string[]; value?: number; editedCode?: boolean }
export type Evidence = {
  project: Project
  rover?: Pose
  bus?: BusFrame
  steps: Record<string, number>
  ms: number
  running: boolean
}
export function exercise(id: LessonId, target: Target) {
  const project = id === 'light' ? lightLab(target) : id === 'coil' ? driverLab(target) : roverLab(target)
  const c = project.circuit
  if (id === 'light') c.parts = c.parts.filter((p) => p.a !== 'U1:3')
  if (id === 'coil') c.parts = c.parts.filter((p) => p.a !== 'U2:9')
  if (c.course) {
    const course = (c.course = timedCourse())
    if (id === 'repair') c.devices!.find((d) => d.id === 'line-left')!.pins[0] = target === 'uno' ? 16 : 27
    if (id === 'sonar') {
      course.wall = 58
      c.blocks![1].state = 0
    }
    if (id === 'battery') course.pack = defaultPack()
    if (['load', 'battery', 'coast'].includes(id))
      course.line = [
        [-105, 0],
        [85, 0],
      ]
    // Isolate the effect of drag from feedback corrections in this experiment.
    if (id === 'load')
      project.code = project.code.replace('kp = 65, ki = 4, kd = 0.22', 'kp = 0, ki = 0, kd = 0')
    if (id === 'coast') course.rampX = -12
  }
  return project
}
export function reconnectCoil(p: Project) {
  return connect(p.circuit, { kind: 'new', from: 'U2:9', color: '#217aff' }, 'U3:1')
}
// Revert only the repaired binding. The normal undo stack may contain
// unrelated changes or be empty after a board switch or reload.
export function restoreRepair(project: Project, editedCode = false) {
  const c = project.circuit
  const device = c.devices?.find((d) => d.id === 'line-left' && d.model === 'IR line sensor')
  const target = c.target ?? 'uno'
  const [original, intended] = target === 'uno' ? [16, 14] : [27, 32]
  if (!device || device.pins[0] !== (editedCode ? original : intended)) return
  const edit = { kind: 'module', device, index: 0 } as const
  if (!editedCode) {
    const circuit = connect(c, edit, gpio(original, target))
    return circuit === c ? undefined : { ...project, circuit }
  }
  if (project.language === 'python') return
  const wired = connect(c, edit, gpio(intended, target))
  const correction = sourceEdits(wired, c, project.code).find((e) => e.device === device.id)
  if (!correction) return
  const code = applyEdit(project.code, correction)
  if (code !== project.code) return { ...project, code }
}

export function assess(progress: Progress, e: Evidence): Progress {
  const { id, results } = progress
  const step = results.length
  if (step >= lessons[id].steps.length) return progress
  const c = e.project.circuit
  const next = (result: string, value?: number) => ({ ...progress, results: [...results, result], value })
  if (id === 'light') {
    const net = connectivity(copper(c))
    const linked = net('U1:3') === net(c.target === 'esp32' ? 'IO21' : 'A4')
    if (!step && !linked && e.running && e.bus?.log.some((s) => s.includes('0x23 NACK')))
      return next('0x23 NACK')
    if (step === 1 && linked) return next('SDA connected')
    const light = e.bus?.lcd.U2?.match(/\d+ lx/)
    if (step === 2 && linked && e.running && light) return next(light[0])
    return progress
  }
  if (id === 'coil') {
    const net = connectivity(copper(c))
    const linked = net('U2:9') === net('U3:1')
    if (!step && !linked && e.running && e.ms >= 750 && e.steps.U2 === 0) return next('0° with open coil')
    if (step === 1 && linked) return next('A1 connected')
    if (step === 2 && linked && e.running && e.steps.U2 === 50) return next('90° turn')
    return progress
  }
  const s = e.rover,
    course = c.course
  if (!course) return progress
  const power = !!c.blocks?.find((b) => b.id === 'U2')?.state
  if (id === 'repair') {
    const pin = c.devices?.find((d) => d.id === 'line-left')?.pins[0]
    const uno = c.target !== 'esp32'
    const original = uno ? 16 : 27
    const intended = uno ? 14 : 32
    const constant = Number(e.project.code.match(/^const int irL = (\d+),/m)?.[1])
    if (!step && pin === intended && constant === intended) return next(uno ? 'A0 restored' : 'IO32 restored')
    if (!step && pin === original && constant === pin)
      return { ...next(uno ? 'Sketch uses A2' : 'Sketch uses IO27'), editedCode: true }
    if (step === 1 && pin === constant && e.running && s?.ir.every(Boolean) && !course.manual)
      return next('Both IR sensors active')
    if (step === 2 && !e.running && pin === original && constant === intended)
      return next(progress.editedCode ? 'Original code restored' : 'Original lead restored')
    return progress
  }
  if (id === 'tune' && step === 1 && !e.running && /const float kp = 60\s*,/.test(e.project.code))
    return next('kp = 60', progress.value)
  if (id === 'coast' && !e.running && step) return { id, results: [] }
  if (!s || !e.running || course.manual) return progress
  if (id === 'tune' && s.cleanFinish && s.laps === 1) {
    if (!step && /const float kp = 65\s*,/.test(e.project.code))
      return next(s.finish.toFixed(2) + ' s', s.finish)
    if (step === 2 && /const float kp = 60\s*,/.test(e.project.code)) return next(s.finish.toFixed(2) + ' s')
  }
  if (id === 'sonar' && !power) {
    if (!step && s.range === 127) return next('127 cm')
    if (step === 1 && course.wall === -20 && s.range === 49) return next('49 cm')
    if (step === 2 && course.sonarAngle === 45 && course.wall === -20 && s.range > 70)
      return next(Math.round(s.range) + ' cm')
  }
  if (id === 'load') {
    if (!step && !course.drag && s.ticks.every((n) => n >= 10)) return next('Both encoders active')
    if (step === 1 && course.drag === 40 && s.right > s.left + 15)
      return next(Math.round(s.right - s.left) + ' RPM gap')
    if (step === 2 && course.drag === 40 && s.ticks[1] > s.ticks[0] + 3)
      return next(s.ticks.join(' / ') + ' ticks')
  }
  if (id === 'battery' && course.pack) {
    const v = packVoltage(c, s)
    if (v == null) return progress
    if (step === 0 && power && s.amps > 0 && v < 5.99) return next(v.toFixed(2) + ' V', v)
    if (step === 1 && !power && s.amps === 0 && v > progress.value!) return next(v.toFixed(2) + ' V', v)
    if (step === 2 && power && s.amps > 0 && v < progress.value!) return next(v.toFixed(2) + ' V')
  }
  if (id === 'coast' && course.rampHeight === 4) {
    if (!step && power && s.travel > 5) return next('Approaching ramp')
    if (step === 1 && !power && Math.abs(s.x - (course.rampX ?? 0)) < 24 && s.left > 20)
      return next('Power off', s.travel)
    if (step === 2 && power) return { id, results: results.slice(0, 1) }
    if (step === 2 && !power && s.amps === 0 && s.travel >= progress.value! + 2) return next('Coasted 2 cm')
  }
  return progress
}
