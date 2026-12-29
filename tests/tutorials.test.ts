import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseGuide, tutorials } from '../src/tutorials.ts'
import { encodeProject, readProject } from '../src/project.ts'
import { execFileSync } from 'node:child_process'
import { controllerType } from '../src/controllers.ts'
import { Hardware } from '../src/compat.ts'

for (const [slug, create] of Object.entries(tutorials))
  test(slug + ' has six sections and working starting circuits in both workspaces', () => {
    const guide = parseGuide(readFileSync(new URL('../tutorials/' + slug + '.md', import.meta.url), 'utf8'))
    assert.ok(guide.title && guide.summary)
    assert.equal(guide.chapters.length, 6)
    guide.chapters.forEach(({ name, body }, i) => {
      assert.ok(name.startsWith(i + 1 + '. '))
      assert.ok(body.length >= 2)
    })
    for (const board of ['uno', 'esp32'] as const) {
      const p = create(board)
      const { circuit: c } = readProject(encodeProject(p))
      assert.equal(c.target, board)
      const active = controllerType(c.blocks?.find((b) => b.id === c.controller)) ?? board
      const wasm = execFileSync('bash', ['simulator/simulate.sh', active.toUpperCase()], {
        input: p.code,
        encoding: 'utf8',
      })
      const hw = new Hardware(board, c.devices ?? [], c)
      const ex = new WebAssembly.Instance(
        new WebAssembly.Module(new Uint8Array(Buffer.from(wasm, 'base64'))),
        {
          env: {
            drive: hw.drive,
            sense: hw.sense,
            clock_us: () => hw.us,
            wait_us: (n: number) => hw.advance(n),
            number: () => {},
            message: () => {},
          },
        },
      ).exports as Record<string, () => void>
      ex.flux_setup()
      ex.flux_loop()
      assert.ok(hw.us > 0)
      if (slug === '09-pid') assert.equal(c.course?.wall, 110)
    }
  })

import { encodeWorkspace, readWorkspace } from '../src/workspace.ts'
test('tutorial bookmarks are board-local, bounded and yield to active lessons', () => {
  const p = tutorials['05-climate']('uno')
  const mark = { slug: '05-climate', page: 5 }
  const saved = readWorkspace(encodeWorkspace(p, undefined, mark))
  assert.deepEqual(saved.guide, mark)
  assert.equal(readWorkspace(encodeProject(saved.project)).guide, undefined)
  for (const bad of [
    { ...mark, slug: 'constructor' },
    { ...mark, page: 6 },
    { ...mark, page: -1 },
    { ...mark, page: 0.5 },
    null,
  ]) {
    assert.equal(
      readWorkspace(JSON.stringify({ ...JSON.parse(encodeProject(p)), guide: bad })).guide,
      undefined,
    )
  }
  assert.equal(readWorkspace(encodeWorkspace(p, { id: 'light', results: [] }, mark)).guide, undefined)
})
