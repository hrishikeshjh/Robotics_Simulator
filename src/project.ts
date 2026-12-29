import { pruneAssembly } from './assembly.ts'
import { controllerType } from './controllers.ts'
import { validCourse } from './rover.ts'
import { breadStrip, validBlocks, socketMap } from './blocks.ts'
import { validList, type Planned } from './inventory.ts'
import { boardPins, holes, type Circuit, type Part } from './circuit.ts'
import { allowed, gpio, models, signalNames } from './hardware.ts'

export type Project = {
  python?: string
  language?: 'python' | 'cpp'
  planned?: Planned[]
  name: string
  code: string
  circuit: Circuit
  lab?: 'd9' | 'pulses'
}
export const kinds = { led: 'LED', wire: 'Jumper wire', resistor: 'Resistor' }

export function clearBreadboard(project: Project): Project {
  const circuit = { ...project.circuit, parts: [], devices: [], blocks: [] }
  delete circuit.controller
  if (circuit.course?.sonarServo) {
    circuit.course = { ...circuit.course }
    delete circuit.course.sonarServo
  }
  return { ...project, circuit: pruneAssembly(circuit) }
}

export function projectRecord({ name, code, circuit, lab, planned, python, language }: Project) {
  return { version: 1, name, code, circuit, lab, planned, python, language }
}

export function encodeProject(project: Project, indent?: number) {
  return JSON.stringify(projectRecord(project), null, indent)
}

const validBend = (bend: unknown) =>
  Array.isArray(bend) && bend.length === 2 && bend.every((v) => Number.isFinite(v) && Math.abs(v) <= 120)
export function readProject(text: string): Project {
  const data = JSON.parse(text)
  // Existing saves predate version tags but have the same shape.
  if (data.version !== undefined && data.version !== 1) throw Error('Unsupported project version')
  const { layout, parts, target = 'uno', devices = [], blocks = [] } = data.circuit
  if (!['esp32', 'uno'].includes(target) || !Array.isArray(devices) || devices.length > 20) throw Error()
  if (data.circuit.course !== undefined && !validCourse(data.circuit.course))
    throw Error('Invalid rover course')
  if (!validBlocks(blocks)) throw Error('Invalid prototype terminals')
  const controller = data.circuit.controller
  if (
    controller !== undefined &&
    (typeof controller !== 'string' ||
      !controllerType(blocks.find((b) => b.id === controller)) ||
      data.language === 'python')
  )
    throw Error('Invalid active controller')
  const sockets = { ...boardPins(target), ...socketMap(blocks) }
  if (
    (data.python !== undefined &&
      (target !== 'esp32' || typeof data.python !== 'string' || data.python.length > 32000)) ||
    (data.language !== undefined &&
      !(data.language === 'cpp' || (data.language === 'python' && typeof data.python === 'string'))) ||
    (data.planned !== undefined && !validList(data.planned)) ||
    (data.lab !== undefined && data.lab !== 'd9' && data.lab !== 'pulses') ||
    typeof data.name !== 'string' ||
    !data.name.trim() ||
    typeof data.code !== 'string' ||
    data.code.length > 32000 ||
    ![layout.bread, layout.uno].every(
      (a) => Array.isArray(a) && a.length === 2 && a.every((n) => Number.isFinite(n) && Math.abs(n) < 10000),
    ) ||
    !Array.isArray(parts) ||
    parts.length > 100 ||
    new Set(parts.map((p) => p.id)).size !== parts.length
  )
    throw Error()
  const used = new Set()
  for (const p of parts) {
    if (
      (p.bend !== undefined && !validBend(p.bend)) ||
      !Object.hasOwn(kinds, p.kind) ||
      typeof p.id !== 'string' ||
      !/^([a-zA-Z0-9-]+)$/.test(p.id) ||
      ['uno', 'bread'].includes(p.id) ||
      (p.kind === 'resistor'
        ? !Number.isInteger(p.ohms) || p.ohms < 10 || p.ohms > 990000
        : !/^#[0-9a-f]{6}$/i.test(p.color))
    )
      throw Error()
    for (const pin of [p.a, p.b]) {
      if (
        typeof pin !== 'string' ||
        (!Object.hasOwn(holes, pin) &&
          !breadStrip(pin, blocks).length &&
          !(p.kind === 'wire' && Object.hasOwn(sockets, pin))) ||
        used.has(pin)
      )
        throw Error()
      used.add(pin)
    }
  }
  const ids = new Set(parts.map((p: Part) => p.id))
  for (const b of blocks) {
    if (ids.has(b.id)) throw Error()
    ids.add(b.id)
  }
  for (const d of devices) {
    if (
      !models.includes(d.model) ||
      (d.model === 'NTC 10K 3950' && (d.value < -40 || d.value > 125)) ||
      (d.model === 'Analog sensor' && (d.value < 0 || d.value > 100)) ||
      (d.pressed !== undefined && typeof d.pressed !== 'boolean') ||
      (d.axisY !== undefined && (!Number.isFinite(d.axisY) || d.axisY < 0 || d.axisY > 100)) ||
      ids.has(d.id) ||
      typeof d.id !== 'string' ||
      !/^[a-z0-9-]{1,64}$/i.test(d.id) ||
      ['uno', 'bread'].includes(d.id) ||
      ![d.x, d.z, d.value, d.humidity].every((n) => Number.isFinite(n) && Math.abs(n) < 10000) ||
      !Array.isArray(d.pins) ||
      (d.bends !== undefined &&
        (!Array.isArray(d.bends) ||
          d.bends.length !== d.pins.length ||
          d.bends.some((b: unknown) => b !== null && !validBend(b)))) ||
      signalNames(d.model).length !== d.pins.length
    )
      throw Error()
    ids.add(d.id)
    d.pins.forEach((n: number, i: number) => {
      const id = gpio(n, target)
      if (!allowed(d.model, target, i).includes(n) || used.has(id)) throw Error()
      used.add(id)
    })
  }
  const mount = data.circuit.course?.sonarServo
  if (mount !== undefined && !devices.some((d) => d.id === mount && d.model === 'SG90')) {
    // Early scanning projects retained the removed servo ID after Clear breadboard.
    if (devices.length || blocks.length || parts.length) throw Error('Invalid sonar mount')
    delete data.circuit.course.sonarServo
  }
  return {
    ...(data.python !== undefined ? { python: data.python } : {}),
    ...(data.language ? { language: data.language } : {}),
    ...(data.planned ? { planned: data.planned } : {}),
    name: data.name,
    code: data.code,
    circuit: pruneAssembly(data.circuit),
    ...(data.lab ? { lab: data.lab } : {}),
  }
}
