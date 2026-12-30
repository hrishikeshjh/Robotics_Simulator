import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  CircuitBoard,
  CodeXml,
  Play,
  Plus,
  Spline,
  Terminal,
  X,
  FolderOpen,
  Move3D,
  Activity,
  Library,
  BookOpen,
  ChartLine,
  UserRound,
} from 'lucide-react'

const progressKey = 'simtronix.tour.step'
const tourKey = 'flux.tour.v1'
export function firstVisit() {
  if (location.search.includes('signin=')) return false
  try {
    return (
      !!sessionStorage.getItem(progressKey) ||
      (!localStorage.getItem(tourKey) && !localStorage.getItem('flux.active'))
    )
  } catch {
    return true
  }
}

const steps = [
  {
    target: '.boardBtn',
    icon: CircuitBoard,
    title: 'Welcome to Simtronix',
    copy: 'Start on the Arduino Uno or switch to ESP32 here. Each board keeps its own circuit and sketch in this browser.',
  },
  {
    target: 'header .project',
    icon: FolderOpen,
    title: 'Keep a copy of your circuit',
    copy: 'Open the project menu to name a build or export its JSON file. This browser autosaves each board. To save to your account, sign in and choose Projects & history.',
  },
  {
    target: '[title="Toggle top view"]',
    icon: Move3D,
    title: 'Get a clear view of the pins',
    copy: 'Drag the empty bench to orbit and zoom in on a header. Switch to the top view for precise breadboard wiring. Fit circuit brings every component back into view.',
  },
  {
    target: '.tools .add',
    icon: Plus,
    title: 'Add a component',
    copy: 'Search for a sensor, LED or motor. Modules get free pins automatically. Select a part on the bench to adjust its settings.',
  },
  {
    target: '.tools .wireTool',
    icon: Spline,
    title: 'Connect two sockets',
    copy: 'Drag between free sockets or use the wire tool to tap each end. Pull a plug to reconnect it, or drag the middle to bend the wire.',
  },
  {
    target: '[title="Trace and probe"]',
    icon: Activity,
    title: 'Follow a signal',
    copy: 'Select Trace and probe, then choose a socket. Connected wires light up together. Probe the Blink output while running to see it switch between 0 and 5 volts on the Uno.',
  },
  {
    target: '.sketchHead',
    icon: CodeXml,
    title: 'Edit your sketch',
    copy: 'Write Arduino C++ here. Open Libraries to check what your parts need, then use Verify to check your sketch without running it.',
  },
  {
    target: '.libraryLink',
    icon: Library,
    title: 'Check library support',
    copy: 'Look up the headers your sketch includes. Check the simulation support and the version installed for board verification. A board library can expose more features than the simulator models.',
  },
  {
    target: '.serial .heading',
    icon: Terminal,
    title: 'Watch the serial monitor',
    copy: 'See what your sketch prints and send messages back. In the Blink example, the monitor reports each time the LED switches.',
  },
  {
    target: '[title="Serial plotter"]',
    icon: ChartLine,
    title: 'Plot a measurement',
    copy: 'Print a number on each line to see a plot. In a rover example, choose Pack voltage and select a point. Switch to Motor current to inspect the same instant.',
  },
  {
    target: '[title="Project menu"]',
    icon: BookOpen,
    title: 'Build with a guide',
    copy: 'Choose Project tutorials for ten step-by-step builds. Guided lessons let you fix a circuit and check your work. Find ready-wired examples in Projects & history.',
  },
  {
    target: '.accountBtn',
    icon: UserRound,
    title: 'Make the bench yours',
    copy: 'Choose a profile mascot and edit your experience under Your account. You can keep using the simulator as a guest. Export your project before leaving a shared computer.',
  },
  {
    target: 'header .run',
    icon: Play,
    title: 'Run the simulation',
    copy: 'Start your sketch with Run simulation. Pause to inspect the circuit, then resume or stop. You can replay this tour in Settings.',
  },
]
export function Tour({ close, canRunBlink }: { close: (start: boolean) => void; canRunBlink: boolean }) {
  const [index, setIndex] = useState(() => {
    try {
      const n = Number(sessionStorage.getItem(progressKey)) - 1
      return Number.isInteger(n) && n >= 0 && n < steps.length ? n : 0
    } catch {
      return 0
    }
  })
  useLayoutEffect(() => {
    try {
      sessionStorage.setItem(progressKey, String(index + 1))
    } catch {
      /* Optional progress. */
    }
  }, [index])
  const root = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const current = steps[index],
    Icon = current.icon
  const last = index === steps.length - 1
  function finish(start = false) {
    try {
      sessionStorage.removeItem(progressKey)
      localStorage.setItem(tourKey, 'done')
    } catch {
      /* Storage may be disabled. */
    }
    root.current?.close()
    close(start)
  }
  useLayoutEffect(() => {
    const node = root.current!
    node.showModal()
    node.querySelector<HTMLButtonElement>('.tourActions .run')?.focus({ preventScroll: true })
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    const target = document.querySelector<HTMLElement>(current.target)
    const card = panel.current!,
      frame = ring.current!
    function position() {
      const r = target?.getBoundingClientRect()
      const w = card.offsetWidth,
        h = card.offsetHeight
      const pad = 12,
        gap = 21
      const clamp = (v: number, max: number) => Math.max(pad, Math.min(v, max - pad))
      if (!r || !r.width || !r.height) {
        Object.assign(card.style, { left: (innerWidth - w) / 2 + 'px', top: (innerHeight - h) / 2 + 'px' })
        frame.hidden = true
        card.dataset.side = 'none'
        return
      }
      frame.hidden = false
      Object.assign(frame.style, {
        left: r.left - 5 + 'px',
        top: r.top - 5 + 'px',
        width: r.width + 10 + 'px',
        height: r.height + 10 + 'px',
      })
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2
      let left = clamp(x - w / 2, innerWidth - w),
        top = r.bottom + gap,
        side = 'below'
      if (top + h > innerHeight - pad) {
        if (r.top - gap - h >= pad) {
          top = r.top - gap - h
          side = 'above'
        } else if (r.left > w + gap + pad) {
          top = clamp(y - h / 2, innerHeight - h)
          left = r.left - gap - w
          side = 'left'
        } else {
          top = clamp(top, innerHeight - h)
          side = 'none'
        }
      }
      card.style.left = left + 'px'
      card.style.top = top + 'px'
      card.style.setProperty('--pointer', Math.min(w - 24, Math.max(24, x - left)) + 'px')
      card.dataset.side = side
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(card)
    if (target) observer.observe(target)
    window.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
    }
  }, [current])
  return (
    <dialog
      ref={root}
      className="tour"
      aria-labelledby="tour-heading"
      aria-describedby="tour-copy"
      onCancel={(e) => {
        e.preventDefault()
        finish()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && !last) setIndex(index + 1)
        if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1)
      }}
    >
      <div ref={ring} className="spotlight" />
      <div className="tourCard" ref={panel}>
        <div className="tourTop">
          <span className="tourSymbol">
            <Icon size={20} />
          </span>
          <div className="tourProgress" aria-hidden="true">
            {steps.map((s, i) => (
              <span key={s.target} className={i <= index ? 'done' : ''} />
            ))}
          </div>
          <span className="tourCount">
            {index + 1} / {steps.length}
          </span>
          <button title="Close tour" aria-label="Close tour" onClick={() => finish()}>
            <X size={17} />
          </button>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2 id="tour-heading">{current.title}</h2>
          <p id="tour-copy">
            {last && canRunBlink
              ? 'Run Blink to see the red LED switch on and off every second. Replay this tour anytime from Settings.'
              : current.copy}
          </p>
        </div>
        <div className="tourActions">
          <button onClick={() => finish()}>{last ? 'Close' : 'Skip tour'}</button>
          <div className="spacer" />
          {index > 0 && <button onClick={() => setIndex(index - 1)}>Back</button>}
          <button className="run" onClick={() => (last ? finish(canRunBlink) : setIndex(index + 1))}>
            {last ? (
              canRunBlink ? (
                <>
                  <Play size={15} fill="currentColor" />
                  Run Blink
                </>
              ) : (
                <>
                  Finish <Check size={16} />
                </>
              )
            ) : (
              <>
                Next <ArrowRight size={15} />
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  )
}
