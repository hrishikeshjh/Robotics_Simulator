import { encodeProject, readProject, type Project } from './project.ts'

// Merge independent records only. Changed endpoints on the same jumper, or
// two different program edits, need a person to choose a version.
export function mergeProject(base: Project, mine: Project, theirs: Project) {
  const conflicts: string[] = []
  function pick<T>(key: string, a: T, b: T, c: T): T {
    const first = JSON.stringify(a),
      local = JSON.stringify(b),
      remote = JSON.stringify(c)
    if (local === first) return c
    if (remote !== first && remote !== local) conflicts.push(key)
    return b
  }
  function records<T extends { id: string }>(a: T[] = [], b: T[] = [], c: T[] = []) {
    const indexes = [a, b, c].map((rows) => new Map(rows.map((row) => [row.id, row])))
    const ids = new Set([...b, ...c, ...a].map((row) => row.id))
    const result: T[] = []
    for (const id of ids) {
      const entry = pick(id, indexes[0].get(id), indexes[1].get(id), indexes[2].get(id))
      if (entry) result.push(entry)
    }
    return result
  }
  const a = base.circuit,
    b = mine.circuit,
    c = theirs.circuit
  const next: Project = {
    name: pick('Project name', base.name, mine.name, theirs.name),
    code: pick('Arduino sketch', base.code, mine.code, theirs.code),
    python: pick('Python program', base.python, mine.python, theirs.python),
    language: pick('Language', base.language, mine.language, theirs.language),
    lab: pick('Lab', base.lab, mine.lab, theirs.lab),
    planned: pick('Part list', base.planned, mine.planned, theirs.planned),
    circuit: {
      target: pick('Controller', a.target, b.target, c.target),
      controller: pick('Active module', a.controller, b.controller, c.controller),
      layout: pick('Layout', a.layout, b.layout, c.layout),
      course: pick('Course', a.course, b.course, c.course),
      parts: records(a.parts, b.parts, c.parts),
      blocks: records(a.blocks, b.blocks, c.blocks),
      devices: records(a.devices, b.devices, c.devices),
    },
  }
  if (!conflicts.length) {
    try {
      return { project: readProject(encodeProject(next)), conflicts }
    } catch {
      conflicts.push('Overlapping terminals or incompatible changes')
    }
  }
  return { conflicts, project: undefined }
}
