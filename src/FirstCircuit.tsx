import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Lightbulb, Pause, Play, Plus, Spline, X } from 'lucide-react'
import { start } from './circuit'
import { measure } from './meter'
import { Engineer } from './Engineer'
import type { Engine } from './scene'
import { completeWelcome, rememberWelcome, type Welcome } from './welcome'
import SimulationWorker from './sim.worker?worker&inline'
import sketch from './blink.ino?raw'
import firmware from './blink.hex?raw'
import './firstCircuit.css'

const loopPreview = sketch
  .split('\n')
  .filter((line) => /digitalWrite|delay/.test(line))
  .map((line) => line.trim())
  .join('\n')

const stages = [
  {
    title: 'Meet the Arduino Uno',
    copy: 'The Uno runs your code. Find A2 on the bottom edge. We’ll use it to turn a red LED on and off.',
    hint: 'A2 can act as a digital output. HIGH sends 5 V and LOW sends 0 V.',
    label: 'Arduino Uno · A2',
    action: 'Add a breadboard',
    pin: 'A2',
  },
  {
    title: 'A home for your parts',
    copy: 'The breadboard holds parts without solder. Each numbered column has two groups of five connected holes.',
    hint: 'Follow column 13. Holes f13 to j13 are connected. The center gap separates them from a13 to e13.',
    label: 'Breadboard · h13',
    action: 'Place the LED',
    pin: 'h13',
  },
  {
    title: 'Meet the LED',
    copy: 'An LED lights up when current flows in the right direction. Its positive leg goes in h13 and its negative leg in i12.',
    hint: 'On a new LED, the longer leg is positive. Keep the legs in separate columns.',
    label: 'Red LED',
    action: 'Add a resistor',
    pin: 'h13',
  },
  {
    title: 'Protect the LED',
    copy: 'This 330 Ω resistor limits current through the LED. One end goes in h12 beside the negative leg in i12. The other goes in h4.',
    hint: 'A resistor works either way around. Put it in the path of the current so it protects the LED.',
    label: '330 Ω resistor',
    action: 'Connect the red wire',
    pin: 'h8',
  },
  {
    title: 'Send a signal',
    copy: 'The red jumper connects A2 to f13, in the same group as the positive leg. Try 5 V. The LED stays dark because the circuit is open.',
    hint: 'Use a free hole in the same group when another leg already occupies the one you need.',
    label: 'A2 → f13',
    action: 'Connect ground',
    pin: 'A2',
  },
  {
    title: 'Close the loop',
    copy: 'The black jumper joins f4 to GND. Current can now travel through the LED and resistor and back to the Uno.',
    hint: 'Switch A2 to 0 V, then 5 V. If the LED stays dark, check the ground wire and the LED legs.',
    label: 'GND → f4',
    action: 'See the code',
    pin: 'GND1',
  },
  {
    title: 'Make it repeat',
    copy: 'The sketch sets A2 as an output in setup(). Then loop() repeatedly turns it on, waits, turns it off and waits again.',
    hint: 'Delays are in milliseconds. After the guide, try changing both delays to 500 to blink twice as fast.',
    label: 'Pin A2',
    action: 'Run Blink',
    pin: 'A2',
  },
  {
    title: 'Your first blink',
    copy: 'Match the red light to the serial monitor. Each “LED on” or “LED off” message comes from the running sketch.',
    hint: 'Pause to freeze the light, then resume. One second on and one second off make a two-second cycle.',
    label: 'Red LED',
    action: 'Open workbench',
    pin: 'h13',
  },
]
const additions = ['l1', 'r1', 'red', 'black']
const previews = stages.map((_, i) => ({
  ...start,
  parts: start.parts.filter((part) => additions.slice(0, Math.max(0, i - 1)).includes(part.id)),
}))

export function FirstCircuit({
  engine,
  welcome,
  close,
}: {
  engine: Engine
  welcome: Welcome
  close: () => void
}) {
  const [index, change] = useState(welcome.step >= 0 && welcome.step < stages.length ? welcome.step : 0)
  const [high, drive] = useState(welcome.step !== 4)
  const [paused, pause] = useState(false)
  const [serial, log] = useState('')
  const [fault, fail] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const worker = useRef<Worker | null>(null)
  const tag = useRef<HTMLDivElement>(null)
  const stage = stages[index]
  const final = index === stages.length - 1
  const replay = welcome.key === 'replay'
  function finish() {
    if (!replay) completeWelcome(welcome.key)
    close()
  }
  function go(next: number) {
    pause(false)
    log('')
    fail(false)
    // Adding the ground wire should leave the voltage the learner selected unchanged.
    if (!(index === 4 && next === 5)) drive(next !== 4)
    change(next)
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (!replay) rememberWelcome({ ...welcome, step: index })
    const el = tag.current!
    dialog.current!.querySelector('.buildLesson')!.scrollTop = 0
    const place = () => {
      const { x, y } = engine.lessonPoint(stage.pin)
      el.style.left = x + 'px'
      el.style.top = y + 'px'
      el.classList.toggle('under', y < 88)
    }
    engine.update(previews[index])
    engine.lessonView(index === 0 ? 'uno' : index === 2 || index === 3 ? 'bread' : 'all')
    place()
    const observer = new ResizeObserver(place)
    observer.observe(el.parentElement!)
    dialog.current?.querySelector<HTMLButtonElement>('.buildNext')?.focus({ preventScroll: true })
    return () => observer.disconnect()
  }, [engine, index, replay, stage, welcome])
  const reading = useMemo(
    () =>
      measure(previews[index], {
        pins: { A2: (index === 4 || index === 5) && high ? 5 : 0 },
        modes: { A2: 'Output' },
      }),
    [index, high],
  )
  const milliamps = reading.currents.l1 ?? 0
  const blinked = serial.includes('LED on') && serial.includes('LED off')
  useLayoutEffect(() => {
    if (!final) engine.light(reading.currents, reading.read, reading.net)
  }, [engine, reading, final])
  useEffect(() => {
    if (!final) return
    const sim = new SimulationWorker()
    worker.current = sim
    let last = -1
    sim.onmessage = ({ data }) => {
      if (data.error) return fail(true)
      if (data.serial) log((s) => (s + data.serial).slice(-160))
      if (last === data.pins?.A2) return
      last = data.pins?.A2
      const reading = measure(start, data)
      engine.light(reading.currents, reading.read, reading.net)
    }
    sim.onerror = () => fail(true)
    sim.postMessage({ type: 'start', hex: firmware })
    return () => {
      sim.terminate()
      worker.current = null
      engine.light({})
    }
  }, [engine, final])
  return (
    <dialog
      ref={dialog}
      className="firstCircuit"
      aria-labelledby="buildTitle"
      onCancel={(e) => {
        e.preventDefault()
        if (replay) finish()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' && index > 0) go(index - 1)
        if (e.key === 'ArrowRight' && !final) go(index + 1)
      }}
    >
      <div className="buildHeader">
        <img src="/simtronix.svg" alt="Simtronix" />
        <span>First circuit</span>
        {replay && (
          <button onClick={() => finish()} aria-label="Close practice">
            <X size={19} />
          </button>
        )}
      </div>
      <div className="buildScene" aria-hidden="true">
        <div className="buildTag" hidden={final} ref={tag}>
          <span>{stage.label}</span>
        </div>
      </div>
      <div className="buildLesson">
        <div className="buildTrack">
          <span>
            Step {index + 1} of {stages.length}
          </span>
          <progress aria-label="Circuit progress" max={stages.length} value={index + 1} />
        </div>
        <div className="buildText">
          <div className="buildGuide">
            <Engineer kit={welcome.kit} portrait />
            <span>{welcome.kit}</span>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <h1 id="buildTitle">{stage.title}</h1>
            <p>{stage.copy}</p>
          </div>
          {(index === 4 || index === 5) && (
            <>
              <div className="buildSwitch">
                <span>A2 output</span>
                {[false, true].map((on) => (
                  <button key={String(on)} aria-pressed={high === on} onClick={() => drive(on)}>
                    {on ? '5 V' : '0 V'}
                  </button>
                ))}
              </div>
              <p className="buildResult" role="status">
                LED {milliamps > 0 ? 'on' : 'off'} · {milliamps.toFixed(1)} mA
                {index === 4 ? ' · Open circuit' : ''}
              </p>
            </>
          )}
          {index === 6 && (
            <>
              <details className="sketchDetail">
                <summary>View the full Arduino sketch</summary>
                <pre className="buildCode">
                  <code>{sketch.trim()}</code>
                </pre>
              </details>
              <pre className="buildCode compactCode">
                <code>{loopPreview}</code>
              </pre>
            </>
          )}
          {final && (
            <div className="buildMonitor">
              <div>
                <span>Serial monitor</span>
                <button
                  disabled={fault}
                  onClick={() => {
                    worker.current?.postMessage({ type: paused ? 'resume' : 'pause' })
                    pause(!paused)
                  }}
                >
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
              </div>
              <pre>
                {fault
                  ? 'Unable to run Blink. Go back and try again.'
                  : serial.trim().split('\n').slice(-2).join('\n') || 'Starting…'}
              </pre>
            </div>
          )}
          <div className="buildHint">
            <Lightbulb size={18} aria-hidden="true" />
            <div>
              <strong>Tip</strong> {stage.hint}
            </div>
          </div>
        </div>
        <div className="buildNav">
          {index > 0 && (
            <button onClick={() => go(index - 1)} aria-label="Back">
              <ArrowLeft size={19} />
            </button>
          )}
          <button
            className="buildNext"
            disabled={final && !blinked && !fault}
            onClick={() => (final ? finish() : go(index + 1))}
          >
            {index < 3 ? (
              <Plus size={18} />
            ) : index < 5 ? (
              <Spline size={18} />
            ) : index === 6 ? (
              <Play size={17} fill="currentColor" />
            ) : final ? (
              <Check size={18} />
            ) : null}
            {final && !blinked && !fault
              ? paused
                ? 'Resume to see the blink'
                : 'Watching for a blink…'
              : stage.action}{' '}
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </dialog>
  )
}
