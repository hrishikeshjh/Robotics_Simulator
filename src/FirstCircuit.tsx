import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleHelp, Compass, Pause, Play, Plus, Spline, X } from 'lucide-react'
import { start } from './circuit'
import { measure } from './meter'
import { Engineer } from './Engineer'
import type { Engine } from './scene'
import { completeWelcome, rememberWelcome, type Welcome } from './welcome'
import SimulationWorker from './sim.worker?worker&inline'
import firmware from './blink.hex?raw'
import './firstCircuit.css'

const stages = [
  {
    title: 'Meet the Arduino Uno',
    copy: 'This little computer follows your code. Let’s give it one job — make a red light blink.',
    hint: 'The black sockets along the edges are called pins. We’ll use two of them.',
    label: 'Arduino Uno',
    action: 'Add a breadboard',
    pin: 'D8',
  },
  {
    title: 'A home for your parts',
    copy: 'The breadboard holds components without solder. Holes in the same group of five are connected inside.',
    hint: 'Look for the white board. We’ll put the two legs of an LED in different groups.',
    label: 'Breadboard',
    action: 'Place the LED',
    pin: 'c9',
  },
  {
    title: 'Meet the LED',
    copy: 'An LED lights up when current flows through it in the right direction. Its two legs are positive and negative.',
    hint: 'The positive leg sits in h13. The negative leg sits in i12.',
    label: 'Red LED',
    action: 'Add a resistor',
    pin: 'h13',
  },
  {
    title: 'Protect the LED',
    copy: 'A resistor limits how much current flows. This 330 Ω resistor keeps the LED from drawing too much.',
    hint: 'The striped part connects h12 to h4. Its h12 end shares a connection with the LED.',
    label: '330 Ω resistor',
    action: 'Connect the red wire',
    pin: 'h8',
  },
  {
    title: 'Send a signal',
    copy: 'The red wire carries the signal from pin A2 to the LED. Sending 5 volts won’t light it yet. The path is still open.',
    hint: 'A2 connects to f13, in the same group as the positive leg of the LED.',
    label: 'A2 → f13',
    action: 'Connect ground',
    pin: 'A2',
  },
  {
    title: 'Close the loop',
    copy: 'The black wire connects f4 to ground (GND). Current can now flow through the LED and resistor back to the Uno.',
    hint: 'Try switching the pin between 5 V and 0 V. Watch the LED respond.',
    label: 'GND → f4',
    action: 'See the code',
    pin: 'GND1',
  },
  {
    title: 'Make it repeat',
    copy: 'The sketch tells A2 to switch on, wait a second, switch off and wait again. The Uno repeats this loop.',
    hint: '',
    label: 'Pin A2',
    action: 'Run Blink',
    pin: 'A2',
  },
  {
    title: 'Your first simulation',
    copy: 'Watch the LED blink. The serial monitor shows the messages your sketch prints. Pause to freeze the circuit.',
    hint: '',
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
  close: (tools: boolean) => void
}) {
  const [index, change] = useState(welcome.step >= 0 && welcome.step < stages.length ? welcome.step : 0)
  const [high, drive] = useState(true)
  const [paused, pause] = useState(false)
  const [serial, log] = useState('')
  const [fault, fail] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const worker = useRef<Worker | null>(null)
  const tag = useRef<HTMLDivElement>(null)
  const stage = stages[index]
  const final = index === stages.length - 1
  const replay = welcome.key === 'replay'
  function finish(tools: boolean) {
    if (!replay) completeWelcome(welcome.key)
    close(tools)
  }
  function go(next: number) {
    pause(false)
    log('')
    fail(false)
    drive(true)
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
  useLayoutEffect(() => {
    if (final) return
    const sample = {
      pins: { A2: index >= 4 && high && index !== 6 ? 5 : 0 },
      modes: { A2: 'Output' as const },
    }
    const reading = measure(previews[index], sample)
    engine.light(reading.currents, reading.read, reading.net)
  }, [index, high, engine, final])
  useEffect(() => {
    if (!final) return
    const sim = new SimulationWorker()
    worker.current = sim
    let last = -1
    sim.onmessage = ({ data }) => {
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
        if (replay) finish(false)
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
          <button onClick={() => finish(false)} aria-label="Close practice">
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
          {index < 5 && (
            <div className="buildHint">
              <CircleHelp size={18} />
              {stage.hint}
            </div>
          )}
          {index === 5 && (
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
                LED {high ? 'on' : 'off'} · {stage.hint}
              </p>
            </>
          )}
          {index === 6 && (
            <pre className="buildCode">
              <code>
                {'digitalWrite(ledPin, HIGH);\ndelay(1000);\ndigitalWrite(ledPin, LOW);\ndelay(1000);'}
              </code>
            </pre>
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
                  : serial.trim().split('\n').slice(-3).join('\n') || 'Starting…'}
              </pre>
            </div>
          )}
        </div>
        <div className="buildNav">
          {index > 0 && (
            <button onClick={() => go(index - 1)} aria-label="Back">
              <ArrowLeft size={19} />
            </button>
          )}
          <button className="buildNext" onClick={() => (final ? finish(false) : go(index + 1))}>
            {index < 3 ? (
              <Plus size={18} />
            ) : index < 5 ? (
              <Spline size={18} />
            ) : index === 6 ? (
              <Play size={17} fill="currentColor" />
            ) : final ? (
              <Check size={18} />
            ) : null}
            {stage.action} <ArrowRight size={17} />
          </button>
        </div>
        {final && (
          <button className="buildTools" onClick={() => finish(true)}>
            <Compass size={17} />
            Tour the workbench controls
          </button>
        )}
      </div>
    </dialog>
  )
}
