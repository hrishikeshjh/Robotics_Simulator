import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exercise, assess, restoreRepair, type Progress } from '../src/lessons.ts'
import { encodeWorkspace, protectAutosave, readWorkspace } from '../src/workspace.ts'
import { encodeProject, readProject } from '../src/project.ts'
import { suggest } from '../src/assist.ts'
import { pose } from '../src/rover.ts'

for (const board of ['uno', 'esp32'] as const) {
  test(board + ' keeps a live measurement with its autosave and out of portable projects', () => {
    const project = exercise('battery', board)
    const progress: Progress = { id: 'battery', results: ['5.79 V', '6.00 V'], value: 5.998 }
    const text = encodeWorkspace(project, progress)
    const restored = readWorkspace(text)
    assert.deepEqual(restored.lesson, progress)
    assert.deepEqual(restored.project, project)
    assert.equal(encodeProject(readProject(text)), encodeProject(project))
    assert.equal(readWorkspace(encodeProject(project)).lesson, undefined)
    assert.equal(encodeWorkspace(project), encodeProject(project))
    const rover = { ...pose(), amps: 0.38 }
    const done = assess(restored.lesson!, { project, rover, running: true, ms: 100, steps: {} })
    assert.equal(done.results.length, 3)
    assert.equal(readWorkspace(encodeWorkspace(project, done)).lesson, undefined)
  })

  test(board + ' reverts just the repaired binding without history or discarded user edits', () => {
    const project = exercise('repair', board)
    const [original, intended] = board === 'uno' ? [16, 14] : [27, 32]
    const { circuit, code } = project
    const wired = suggest(circuit, code).circuit
    wired.course!.wall = 45
    const restored = restoreRepair({ ...project, circuit: wired })
    assert.equal(restored?.circuit.course?.wall, 45)
    assert.equal(restored?.circuit.devices?.find((d) => d.id === 'line-left')?.pins[0], original)
    wired.parts.push({
      id: 'extra',
      kind: 'wire',
      a: board === 'uno' ? 'A2' : 'IO27',
      b: 'b5',
      color: '#217aff',
      ohms: 0,
    })
    assert.equal(restoreRepair({ ...project, circuit: wired }), undefined)
    const edited = code.replace('irL = ' + intended, 'irL = ' + original)
    const suffix = '\n// Keep this new note'
    assert.equal(restoreRepair({ ...project, code: edited + suffix }, true)?.code, code + suffix)
    assert.equal(restoreRepair({ ...project, code: edited + '\nint irL = 9;' }, true), undefined)
  })
}

test('bad lesson metadata cannot invalidate a valid autosave or create a completed lesson', () => {
  const project = exercise('sonar', 'uno')
  const base = JSON.parse(encodeProject(project))
  const valid = { version: 1, id: 'sonar', results: ['127 cm'] }
  for (const checkpoint of [
    null,
    1,
    {},
    { ...valid, version: 2 },
    { ...valid, id: 'constructor' },
    { ...valid, id: 'battery' },
    { ...valid, results: [{}] },
    { ...valid, results: ['a', 'b', 'c'] },
    { ...valid, editedCode: true },
    { ...valid, value: '5' },
  ]) {
    const saved = readWorkspace(JSON.stringify({ ...base, checkpoint }))
    assert.equal(saved.lesson, undefined)
    assert.deepEqual(saved.project, project)
  }
})

test('coasting measurements cannot span a restart or an intervening powered stretch', () => {
  const project = exercise('coast', 'uno')
  project.circuit.course!.rampHeight = 4
  const progress: Progress = { id: 'coast', results: ['Approaching ramp', 'Power off'], value: 65 }
  const evidence = { project, steps: {}, ms: 1000, rover: { ...pose(), travel: 75 }, running: true }
  assert.equal(assess(progress, evidence).results.length, 1)
  assert.equal(assess(progress, { ...evidence, running: false }).results.length, 0)
  const saved = readWorkspace(encodeWorkspace(project, progress))
  assert.deepEqual(saved.lesson, { id: 'coast', results: [] })
  assert.equal(saved.project.circuit.course?.rampHeight, 4)
})

test('autosaves stay readable during a rename and reject oversized sketches before writing', () => {
  const project = exercise('repair', 'esp32')
  const draft = { ...project, name: '  ' }
  assert.deepEqual(readWorkspace(encodeWorkspace(draft)).project, { ...project, name: 'Untitled circuit' })
  assert.equal(draft.name, '  ')
  for (const key of ['code', 'python']) {
    const limit = 'a'.repeat(32000)
    assert.doesNotThrow(() => readWorkspace(encodeWorkspace({ ...project, [key]: limit })))
    assert.throws(() => encodeWorkspace({ ...project, [key]: limit + 'a' }), /32,000/)
  }
})

test('protects the original autosave when a newer version or invalid file cannot be opened', () => {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, text: string) => data.set(key, text),
  }
  assert.equal(protectAutosave(storage, 'uno'), null)
  const future = '{"version":2}'
  data.set('uno', future)
  assert.equal(protectAutosave(storage, 'uno'), future)
  assert.equal(data.get('uno.recovery'), future)
  data.set('uno', encodeWorkspace(exercise('repair', 'uno')))
  assert.equal(protectAutosave(storage, 'uno'), future)
  data.set('uno', 'damaged')
  assert.throws(() => protectAutosave(storage, 'uno'), /already exists/)
  assert.equal(data.get('uno'), 'damaged')
  assert.equal(data.get('uno.recovery'), future)
  assert.equal(protectAutosave(storage, 'esp32'), null)
})
