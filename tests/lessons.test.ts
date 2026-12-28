import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { assess, exercise, lessons, reconnectCoil, type LessonId, type Progress } from '../src/lessons.ts'
import { readProject, encodeProject } from '../src/project.ts'
import { Hardware } from '../src/compat.ts'
import { suggest } from '../src/assist.ts'

for (const target of ['uno', 'esp32'] as const) {
  for (const id of Object.keys(lessons) as LessonId[]) {
    test(target + ' guided exercise · ' + id, () => {
      const project = readProject(encodeProject(exercise(id, target)))
      let state: Progress = { id, results: [] }
      const c = project.circuit
      const course = c.course!
      const check = (hw?: Hardware) => {
        state = assess(state, {
          project,
          ms: (hw?.us ?? 0) / 1000,
          rover: hw?.rover,
          bus: hw?.bus.frame,
          steps: hw?.steps ?? {},
          running: !!hw,
        })
      }
      function start() {
        const hw = new Hardware(target, project.circuit.devices ?? [], project.circuit)
        const binary = execFileSync('bash', ['simulator/simulate.sh', target.toUpperCase()], {
          input: project.code,
          encoding: 'utf8',
        })
        const wasm = new WebAssembly.Module(new Uint8Array(Buffer.from(binary, 'base64')))
        const env = {
          drive: hw.drive,
          sense: hw.sense,
          message: () => {},
          number: () => {},
          clock_us: () => hw.us,
          wait_us: (dt: number) => hw.advance(dt),
        }
        const ex = new WebAssembly.Instance(wasm, { env }).exports as Record<string, () => void>
        ex.flux_setup()
        return function run(until: number) {
          hw.setCircuit(project.circuit)
          while (hw.us < until * 1000) {
            ex.flux_loop()
            check(hw)
          }
        }
      }
      check()
      assert.deepEqual(state.results, [])
      if (id === 'repair') {
        const original = project.circuit
        const plan = suggest(c, project.code)
        assert.equal(plan.steps.length, 1)
        project.circuit = plan.circuit
        check()
        const hw = new Hardware(target, project.circuit.devices!, project.circuit)
        hw.advance(20000)
        check(hw)
        project.circuit = original
        check()
      } else if (id === 'light' || id === 'coil') {
        start()(500)
        assert.equal(state.results.length, 1)
        project.circuit = id === 'light' ? suggest(c, project.code).circuit : reconnectCoil(project)
        check()
        assert.equal(state.results.length, 2)
        start()(500)
      } else {
        if (id === 'coast') course.rampHeight = 4
        const run = start()
        switch (id) {
          case 'battery':
            run(350)
            c.blocks![1].state = 0
            run(700)
            c.blocks![1].state = 1
            run(950)
            break
          case 'sonar':
            run(100)
            course.wall = -20
            run(200)
            course.sonarAngle = 45
            run(300)
            break
          case 'load':
            run(600)
            course.drag = 40
            run(1700)
            break
          case 'coast':
            run(1900)
            c.blocks![1].state = 0
            run(2400)
            break
          case 'tune':
            run(4100)
            project.code = project.code.replace('kp = 65', 'kp = 60')
            check()
            start()(4200)
            break
        }
      }
      assert.equal(state.results.length, 3, state.results.join(' / '))
      const completed = state
      check()
      assert.equal(state, completed)
    })
  }
}

test('the repair lesson accepts a source correction and waits for code undo', async () => {
  const { sourceEdits, applyEdit } = await import('../src/sourceFix.ts')
  const project = exercise('repair', 'uno')
  const { code, circuit } = project
  const edit = sourceEdits(circuit, suggest(circuit, code).circuit, code)[0]
  project.code = applyEdit(code, edit)
  const evidence = { project, steps: {}, ms: 0, running: false }
  let progress = assess({ id: 'repair', results: [] }, evidence)
  assert.equal(progress.editedCode, true)
  const hw = new Hardware('uno', circuit.devices!, circuit)
  hw.advance(20000)
  progress = assess(progress, { ...evidence, running: true, rover: hw.rover })
  assert.equal(progress.results.length, 2)
  assert.equal(assess(progress, evidence), progress)
  project.code = code
  assert.equal(assess(progress, evidence).results.length, 3)
})
