import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronRight, X } from 'lucide-react'
import { tutorials, parseGuide, type Bookmark } from './tutorials'
import { saveSnapshot } from './snapshots'
import type { Project } from './project'
import './tutorials.css'

const source = import.meta.glob('../tutorials/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const guides = Object.entries(tutorials).map(([slug, create]) => ({
  slug,
  create,
  ...parseGuide(source['../tutorials/' + slug + '.md']),
}))
type Chapter = (typeof guides)[number]['chapters'][number]

function Text({ chapter }: { chapter: Chapter }) {
  return (
    <>
      <h3>{chapter.name}</h3>
      {chapter.body.map((p, i) => (
        <p key={i}>
          {p
            .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
            .map((s, j) =>
              s.startsWith('**') ? (
                <strong key={j}>{s.slice(2, -2)}</strong>
              ) : s.startsWith('`') ? (
                <code key={j}>{s.slice(1, -1)}</code>
              ) : (
                s
              ),
            )}
        </p>
      ))}
    </>
  )
}

function Shelf({
  project,
  close,
  start,
  mark,
}: {
  project: Project
  close: () => void
  start: (p: Project, mark: Bookmark) => void
  mark?: Bookmark
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [slug, select] = useState(mark?.slug ?? guides[0].slug)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const guide = guides.find((g) => g.slug === slug)!
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  async function begin() {
    setBusy(true)
    try {
      const lab = guide.create(project.circuit.target ?? 'uno')
      await saveSnapshot('Before tutorial · ' + project.name, project)
      start(lab, { slug, page: 0 })
    } catch {
      setBusy(false)
      warn('Could not save your project. Check browser storage before starting.')
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Project tutorials"
      className="guideShelf"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="guideHeading">
        <BookOpen size={19} />
        <strong>Project tutorials</strong>
        <button aria-label="Close tutorials" disabled={busy} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="guideColumns">
        <nav aria-label="Project list">
          {guides.map((g) => (
            <button
              key={g.slug}
              disabled={busy}
              onClick={() => select(g.slug)}
              aria-pressed={slug === g.slug}
            >
              <span>{g.slug.slice(0, 2)}</span>
              {g.title}
            </button>
          ))}
        </nav>
        <select
          aria-label="Choose a tutorial"
          value={slug}
          disabled={busy}
          onChange={(e) => select(e.target.value)}
        >
          {guides.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.slug.slice(0, 2)} · {g.title}
            </option>
          ))}
        </select>
        <article key={slug} tabIndex={0}>
          <small>
            {slug === '01-dial'
              ? 'Arduino Nano'
              : project.circuit.target === 'esp32'
                ? 'ESP32'
                : 'Arduino Uno'}{' '}
            · {guide.chapters.length} steps
          </small>
          <h2>{guide.title}</h2>
          <p>{guide.summary}</p>
          {guide.chapters.map((chapter) => (
            <Text key={chapter.name} chapter={chapter} />
          ))}
        </article>
      </div>
      <div className="guideActions">
        <span>{error || 'Your current project will be saved in device history.'}</span>
        {mark?.slug === slug && <button onClick={close}>Continue</button>}
        <button className="run" disabled={busy} onClick={begin}>
          {busy ? 'Saving…' : mark?.slug === slug ? 'Restart project' : 'Start project'}
          <ArrowRight size={15} />
        </button>
      </div>
    </dialog>
  )
}

type Props = {
  project: Project
  mark?: Bookmark
  library: boolean
  close: () => void
  show: () => void
  start: (p: Project, m: Bookmark) => void
  update: (m?: Bookmark) => void
}
export default function TutorialReader({ project, mark, library, close, show, start, update }: Props) {
  const [expanded, expand] = useState(true)
  const guide = guides.find((g) => g.slug === mark?.slug)
  return (
    <>
      {library && <Shelf {...{ project, start, close, mark }} />}
      {guide && mark && (
        <div className="guideCard" role="region" aria-label="Tutorial step">
          <div className="guideHeading">
            <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              <strong>{guide.title}</strong>
            </button>
            <button aria-label="Read full tutorial" title="Read full tutorial" onClick={show}>
              <BookOpen size={15} />
            </button>
            <button aria-label="End tutorial" title="End tutorial" onClick={() => update()}>
              <X size={15} />
            </button>
          </div>
          {expanded && (
            <>
              <div className="guidePage" key={mark.page} tabIndex={0} aria-live="polite">
                <Text chapter={guide.chapters[mark.page]} />
              </div>
              <div className="guideActions">
                <button disabled={!mark.page} onClick={() => update({ ...mark, page: mark.page - 1 })}>
                  <ArrowLeft size={14} />
                  Back
                </button>
                <span>
                  {mark.page + 1} / {guide.chapters.length}
                </span>
                {mark.page + 1 === guide.chapters.length ? (
                  <button onClick={show}>All projects</button>
                ) : (
                  <button onClick={() => update({ ...mark, page: mark.page + 1 })}>
                    Next step
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}
