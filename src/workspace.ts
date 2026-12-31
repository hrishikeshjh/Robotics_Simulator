import { bookmark, type Bookmark } from './tutorials.ts'
import { lessons, type Progress } from './lessons.ts'
import { projectRecord, readProject, type Project } from './project.ts'

export type Workspace = { project: Project; lesson?: Progress; guide?: Bookmark }

// A checkpoint belongs to exactly one board autosave. Keep it in the same
// storage write as its circuit, outside the portable project and share format.
export function encodeWorkspace(project: Project, lesson?: Progress, guide?: Bookmark) {
  // The name field can be empty between keystrokes, including during a reload.
  const name = project.name.trim() ? project.name : 'Untitled circuit'
  if (project.code.length > 32000 || (project.python?.length ?? 0) > 32000)
    throw Error('Sketch exceeds the project limit of 32,000 characters.')
  const active = lesson && lesson.results.length < lessons[lesson.id].steps.length
  return JSON.stringify({
    ...projectRecord(project),
    name,
    guide: active ? undefined : bookmark(guide),
    checkpoint: active ? { version: 1, ...lesson } : undefined,
  })
}

function checkpoint(data: unknown): Progress | undefined {
  if (!data || typeof data !== 'object') return
  const { version, id, results, value, editedCode } = data as Partial<Progress> & { version?: number }
  if (
    version !== 1 ||
    typeof id !== 'string' ||
    !Object.hasOwn(lessons, id) ||
    !Array.isArray(results) ||
    results.length >= lessons[id].steps.length ||
    results.some((r) => typeof r !== 'string' || !r.length || r.length > 80) ||
    (value !== undefined && !Number.isFinite(value)) ||
    (results.length && (id === 'battery' || id === 'tune') && value === undefined) ||
    (editedCode !== undefined && (id !== 'repair' || typeof editedCode !== 'boolean'))
  )
    return
  // The power-off position belongs to a running simulation. A new run
  // cannot be compared against the previous run's travel counter.
  if (id === 'coast' && results.length) return { id, results: [] }
  return { id, results, ...(value !== undefined && { value }), ...(editedCode && { editedCode }) }
}

export function readWorkspace(text: string): Workspace {
  const project = readProject(text)
  const data = JSON.parse(text)
  const lesson = checkpoint(data.checkpoint)
  const guide = !lesson && bookmark(data.guide)
  return { project, lesson, ...(guide && { guide }) }
}

// Check the previous value once when entering a board. Never replace an unknown
// file format with a starter circuit unless the original has been preserved.
export function protectAutosave(storage: Pick<Storage, 'getItem' | 'setItem'>, key: string) {
  const previous = storage.getItem(key)
  const backup = key + '.recovery'
  const existing = storage.getItem(backup)
  if (previous !== null) {
    try {
      readWorkspace(previous)
    } catch {
      if (existing !== null && existing !== previous)
        throw Error('A recovery copy already exists. Export your work before continuing.')
      storage.setItem(backup, previous)
      return previous
    }
  }
  return existing
}
