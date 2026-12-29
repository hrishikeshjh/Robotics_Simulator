import { useEffect, useState } from 'react'
import { BookOpen, Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import { assess, lessons, exercise, type Evidence, type LessonId, type Progress } from './lessons'
import type { Project } from './project'
import { saveSnapshot } from './snapshots'
import './lessons.css'

const key = (id: LessonId) => 'simtronix.completed.' + id
const ids = Object.keys(lessons) as LessonId[]
function completed(id: LessonId) {
  try {
    return localStorage.getItem(key(id)) === 'yes'
  } catch {
    return false
  }
}
export function useLesson({ project, rover, bus, steps, ms, running }: Evidence, initial?: Progress) {
  const [lesson, setLesson] = useState<Progress | undefined>(initial)
  useEffect(() => {
    if (lesson && lesson.results.length === lessons[lesson.id].steps.length) {
      try {
        localStorage.setItem(key(lesson.id), 'yes')
      } catch {
        /* Storage is optional during a lesson. */
      }
    }
  }, [lesson])
  useEffect(() => {
    if (!lesson || lesson.results.length === lessons[lesson.id].steps.length) return
    const next = assess(lesson, { project, rover, bus, steps, ms, running })
    if (next !== lesson) setLesson(next)
  }, [lesson, project, rover, bus, steps, ms, running])
  return { lesson, setLesson }
}
export function LessonPicker({
  project,
  start,
  close,
}: {
  project: Project
  start: (p: Project, id: LessonId) => void
  close: () => void
}) {
  const [saving, busy] = useState(false)
  const [error, warn] = useState(false)
  const target = project.circuit.target ?? 'uno'
  async function select(id: LessonId) {
    busy(true)
    try {
      const next = exercise(id, target)
      await saveSnapshot('Before lesson · ' + project.name, project)
      start(next, id)
    } catch {
      warn(true)
      busy(false)
    }
  }
  return (
    <div className="shade" onClick={saving ? undefined : close}>
      <section
        className="lessonPicker"
        role="dialog"
        aria-label="Guided lessons"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row">
          <BookOpen size={20} />
          <b>Guided lessons</b>
          <div className="spacer" />
          <button aria-label="Close" disabled={saving} onClick={close}>
            <X size={17} />
          </button>
        </div>
        <p>
          Choose a three-step experiment for {target === 'uno' ? 'Arduino Uno' : 'ESP32'}. Your current work
          will be saved in device history before the lesson opens.
        </p>
        <div className="lessonChoices">
          {ids.map((id) => {
            const done = completed(id)
            return (
              <button key={id} disabled={saving} onClick={() => select(id)}>
                <span>{lessons[id].topic}</span>
                {lessons[id].title}
                {done ? <Check size={17} aria-label="Completed" /> : <ChevronRight size={17} />}
              </button>
            )
          })}
        </div>
        {error && (
          <p role="alert">
            Could not save a snapshot. Check browser storage and project settings. Your work is unchanged.
          </p>
        )}
      </section>
    </div>
  )
}

export function LessonCard({
  progress,
  close,
  pick,
  diagnose,
  findGain,
  reconnect,
  running,
  undo,
}: {
  progress: Progress
  close: () => void
  pick: () => void
  diagnose: () => void
  findGain: () => void
  reconnect: () => void
  running: boolean
  undo: () => void
}) {
  const [expanded, expand] = useState(true)
  const { id, results } = progress
  const { title, steps } = lessons[id]
  const index = results.length
  const done = index === steps.length
  return (
    <section className={'lessonCard' + (done ? ' complete' : '')} aria-label="Current lesson">
      <div>
        <button className="lessonToggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {done ? <Check size={15} /> : <ChevronDown size={15} />}
          <strong>{title}</strong>
          <span>{done ? 'Complete' : index + 1 + ' / ' + steps.length}</span>
        </button>
        <button aria-label="End lesson" title="End lesson" onClick={close}>
          <X size={15} />
        </button>
      </div>
      {expanded && (
        <div className="lessonBody" aria-live="polite">
          {done ? (
            <p>{results.join(' · ')}</p>
          ) : (
            <p>
              {!running && index > 0 && ['sonar', 'battery', 'load'].includes(id) && (
                <strong>Run the simulation to continue. </strong>
              )}
              {progress.editedCode && index === 2
                ? 'Stop, then undo the code edit with Ctrl+Z or restore the original irL value below.'
                : steps[index]}
            </p>
          )}
          {done && (
            <button onClick={pick}>
              More lessons <ChevronRight size={14} />
            </button>
          )}
          {((id === 'light' && index === 1) || (id === 'repair' && index === 0)) && (
            <button onClick={diagnose}>Review wiring</button>
          )}
          {id === 'tune' && index === 1 && <button onClick={findGain}>Select kp value</button>}
          {id === 'coil' && index === 1 && <button onClick={reconnect}>Connect U2 A1 → U3 A1</button>}
          {id === 'repair' && index === 2 && (
            <button onClick={undo}>{progress.editedCode ? 'Restore irL' : 'Stop and undo'}</button>
          )}
        </div>
      )}
    </section>
  )
}
