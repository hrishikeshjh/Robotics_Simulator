import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { projectStore } from '../server/projects.ts'
import { encodeProject } from '../src/project.ts'
import { roverLab } from '../src/rover.ts'
test('private projects, explicit sharing, conflict protection, history and revocation', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const request = projectStore(db)
  const body = encodeProject(roverLab('uno'))
  const { id } = request('owner', { op: 'create', body }).data as { id: string }
  assert.ok(id)
  assert.equal(request('other', { op: 'open', id }).status, 404)
  assert.equal(request(null, { op: 'open', id }).status, 404)
  function link(edit: boolean) {
    return (request('owner', { op: 'invite', id, edit }).data as { token: string }).token
  }
  const viewer = link(false),
    editor = link(true)
  assert.equal(request(null, { op: 'open', token: viewer }).status, 200)
  const save = { op: 'save', body, revision: 1 }
  assert.equal(request('other', { ...save, token: viewer }).status, 403)
  assert.equal(request(null, { ...save, token: editor }).status, 401)
  assert.equal(request('other', { ...save, token: editor }).status, 200)
  assert.deepEqual(request('other', { op: 'revision', token: editor }).data, { revision: 2 })
  assert.equal(request('other', { op: 'revision', token: viewer }).status, 403)
  assert.equal(request('owner', { ...save, id }).status, 409)
  assert.deepEqual({ ...request('owner', { id, op: 'version', revision: 1 }).data }, { body })
  assert.equal(request('other', { op: 'revoke', token: editor }).status, 403)
  assert.equal(request('owner', { op: 'revoke', id }).status, 200)
  assert.equal(request('other', { op: 'revision', token: editor }).status, 404)
  assert.equal(request('other', { op: 'open', token: editor }).status, 404)
  assert.equal(request(null, { op: 'open', token: viewer }).status, 404)
})

test('portable snapshot copies include the full course, and comparison detects changed code and wiring', async () => {
  const { compare, portable, unpack } = await import('../src/snapshots.ts')
  const lab = roverLab('esp32')
  const restored = await unpack(await portable(lab))
  assert.deepEqual(restored, lab)
  restored.circuit.course!.wall = 16
  restored.code += '// edit'
  restored.circuit.parts.pop()
  assert.deepEqual(compare(lab, restored), { lines: 1, added: 0, removed: 1, changed: 0, course: true })
  await assert.rejects(unpack('#copy=invalid'))
})

test('concurrent edits merge by ID but never silently resolve a conflict', async () => {
  const { mergeProject } = await import('../src/merge.ts')
  const base = roverLab('uno'),
    mine = structuredClone(base),
    theirs = structuredClone(base)
  mine.code += '// my sketch'
  theirs.circuit.blocks![0].x += 6
  const result = mergeProject(base, mine, theirs)
  assert.equal(result.project?.code, mine.code)
  assert.equal(result.project?.circuit.blocks![0].x, theirs.circuit.blocks![0].x)
  theirs.code += '// another sketch'
  assert.deepEqual(mergeProject(base, mine, theirs).conflicts, ['Arduino sketch'])
  theirs.code = base.code
  mine.circuit.parts.push({ ...base.circuit.parts[0], id: 'extra1', a: 'f1', b: 'f2' })
  theirs.circuit.parts.push({ ...base.circuit.parts[0], id: 'extra2', a: 'f1', b: 'f3' })
  assert.equal(mergeProject(base, mine, theirs).project, undefined)
})
