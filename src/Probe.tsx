import {socketMap,terminalName} from './blocks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ChevronDown, ChevronUp, X, Unplug, Plug, Plus, ArrowLeftRight } from 'lucide-react'
import { boardPins, holes, type Circuit, type Part } from './circuit'
import { d9, labSteps } from './d9'
import { resistance, type measure } from './meter'
import './probe.css'
import { Scope, type CaptureProps } from './Scope'

function Trace({ ms, volts }: { ms: number; volts: number | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const points = useRef<{ t: number; v: number | null }[]>([])
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    const samples = points.current
    if (!ms || ms < (samples.at(-1)?.t ?? 0)) samples.length = 0
    while (samples.length > 1 && samples[1].t < ms - 2000) samples.shift()
    if (ms) samples.push({ t: ms, v: volts })
    ctx.clearRect(0, 0, 480, 100)
    ctx.beginPath()
    let previous: number | null = null
    for (const { t, v } of samples) {
      const x = 478 - (ms - t) * 0.238
      if (previous !== null) ctx.lineTo(x, previous)
      previous = v === null ? null : 50 - v * 8.5
      if (previous !== null) ctx.lineTo(x, previous)
    }
    ctx.lineWidth = 3.5
    ctx.lineJoin = 'round'
    ctx.strokeStyle = getComputedStyle(canvas.current!).color
    ctx.stroke()
  }, [ms, volts])
  return (
    <canvas ref={canvas} width="480" height="100" aria-label="Last two simulated seconds, −5 to +5 volts" />
  )
}

type Props = CaptureProps & {
  pulseLab: boolean
  circuit: Circuit
  meter: ReturnType<typeof measure>
  pin: string
  select: (pin: string) => void
  close: () => void
  ms: number
  running: boolean
  lab: boolean
  change: (circuit: Circuit) => void
}

export function Probe({
  circuit,
  meter,
  pin,
  select,
  close,
  ms,
  running,
  lab,
  change,
  pulseLab,
  history,
  paused,
  togglePause,
}: Props) {
  const [mode, setMode] = useState(pulseLab ? 'Logic' : 'Meter')
  const [reference, setReference] = useState('GND1')
  const [collapsed, collapse] = useState(false)
  const [ohms, setOhms] = useState(false)
  const ground = useRef<Part>(d9.circuit.parts[3])
  const [chosen, choose] = useState('')
  const info = useMemo(() => meter.describe(pin), [meter, pin])
  const ref = useMemo(() => meter.describe(reference), [meter, reference])
  const voltage =
    typeof info.value === 'number' && typeof ref.value === 'number' ? info.value - ref.value : null
  const resistanceMode = ohms && !running
  const resistanceValue = useMemo(
    () => (resistanceMode ? resistance(circuit, pin, reference) : null),
    [circuit, pin, reference, resistanceMode],
  )
  const reading = resistanceMode
    ? typeof resistanceValue === 'number'
      ? Number(resistanceValue.toFixed(2)) + ' Ω'
      : resistanceValue
    : voltage !== null
      ? (Math.abs(voltage) < 0.005 ? 0 : voltage).toFixed(2) + ' V'
      : typeof info.value === 'string'
        ? info.value
        : 'Ref. ' + ref.value
  const options = useMemo(
    () =>
      Object.entries({ Controller: boardPins(circuit.target), Breadboard: holes, Modules:socketMap(circuit.blocks) }).map(([name, group]) => (
        <optgroup key={name} label={name}>
          {Object.keys(group).map((id) => (
            <option key={id} value={id}>{terminalName(id,circuit.blocks)}</option>
          ))}
        </optgroup>
      )),
    [circuit.target,circuit.blocks],
  )
  const branches = circuit.parts.filter((p) => p.kind !== 'wire')
  const branch =
    branches.find((p) => p.id === chosen) ?? branches.find((p) => p.kind === 'led') ?? branches[0]
  const step = circuit.parts.length
  const guided =
    lab &&
    step <= 4 &&
    !circuit.devices?.length && !circuit.blocks?.length &&
    circuit.parts.every((p, i) => {
      const expected = d9.circuit.parts[i]
      return p.id === expected.id && p.kind === expected.kind && p.a === expected.a && p.b === expected.b
    })
  function next() {
    const complete = step === 4
    if (complete) ground.current = circuit.parts[3]
    const nextPart = step === 3 ? ground.current : d9.circuit.parts[step]
    change({
      ...circuit,
      parts: complete ? circuit.parts.slice(0, 3) : [...circuit.parts, nextPart],
    })
    select(complete ? 'c16' : ['D9', 'b14', 'c16', 'D9'][step])
  }
  const current = branch && meter.currents[branch.id]
  const status = [
    info.io && info.io !== pin ? info.io : '',
    info.signal,
    ms ? info.mode : '',
    info.logic,
    info.pins.length + (info.pins.length === 1 ? ' contact' : ' contacts'),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section
      className={'probePanel' + (collapsed ? ' compact' : mode !== 'Meter' ? ' wide' : '')}
      aria-label="Circuit probe"
    >
      <div className="probeHead">
        <Activity size={17} />
        <strong>
          {collapsed
            ? pin + ' · ' + (mode === 'Meter' ? reading : mode)
            : mode === 'Scope'
              ? 'Oscilloscope'
              : mode === 'Logic'
                ? 'Logic analyzer'
                : guided
                  ? 'D9 LED lab'
                  : 'Circuit probe'}
        </strong>
        {!collapsed && mode === 'Meter' && <span>{ms ? 'DC sample' : 'Offline'}</span>}
        <button title={collapsed ? 'Expand probe' : 'Minimize probe'} onClick={() => collapse(!collapsed)}>
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </button>
        <button title="Close probe" onClick={close}>
          <X />
        </button>
      </div>
      {!collapsed && (
        <>
          <div className="probeTabs" role="group" aria-label="Instrument">
            {['Meter', 'Scope', 'Logic'].map((name) => (
              <button key={name} aria-pressed={mode === name} onClick={() => setMode(name)}>
                {name}
              </button>
            ))}
          </div>
          {mode !== 'Meter' ? (
            <Scope
              circuit={circuit}
              primary={info.io || pin}
              select={select}
              history={history}
              ms={ms}
              logic={mode === 'Logic'}
              paused={paused}
              togglePause={togglePause}
            />
          ) : (
            <>
              <div className="probePorts">
                <label>
                  +
                  <select aria-label="Probe contact" value={pin} onChange={(e) => select(e.target.value)}>
                    {options}
                  </select>
                </label>
                <button
                  title="Swap probes"
                  onClick={() => {
                    select(reference)
                    setReference(pin)
                  }}
                >
                  <ArrowLeftRight />
                </button>
                <label>
                  −
                  <select
                    aria-label="Reference contact"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  >
                    {options}
                  </select>
                </label>
                <button
                  disabled={running}
                  title={running ? 'Stop to measure resistance' : 'Measure resistance'}
                  aria-pressed={resistanceMode}
                  className={resistanceMode ? 'active' : ''}
                  onClick={() => setOhms(!ohms)}
                >
                  Ω
                </button>
              </div>
              <div className="probeReading">
                <div>
                  <output>{reading}</output>
                  <small>{status}</small>
                </div>
                {!resistanceMode && ms > 0 && (
                  <figure>
                    <Trace key={pin + '/' + reference} ms={ms} volts={voltage} />
                    <figcaption>±5 V · 2 s</figcaption>
                  </figure>
                )}
              </div>
              {branch && !resistanceMode && (
                <div className="probeBranch">
                  <select
                    aria-label="Current through branch"
                    value={branch.id}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {branches.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.kind === 'led' ? 'LED' : p.ohms + ' Ω'} · {p.a} → {p.b}
                      </option>
                    ))}
                  </select>
                  <strong>
                    {!ms ? '— mA' : current === undefined ? 'Unsafe' : current.toFixed(2) + ' mA'}
                  </strong>
                </div>
              )}
              {guided && step < 4 && (
                <p>
                  {step + 1}/4 · {labSteps[step]}
                </p>
              )}
              {(!guided || step === 4) && (
                <p>
                  {resistanceMode
                    ? 'Unpowered resistor networks only.'
                    : !ms
                      ? 'Run to measure. Select any pin, hole or jumper to trace it.'
                      : branch?.kind === 'led'
                        ? 'LED model · ' + (branch.color === '#217aff' ? 3 : 2) + ' V drop + 12 Ω internal'
                        : 'Select a pin, hole or jumper to trace it.'}
                </p>
              )}
              {guided && (
                <button className="labAction" onClick={next}>
                  {step === 4 ? <Unplug /> : step === 3 ? <Plug /> : <Plus />}
                  {
                    [
                      'Connect D9',
                      'Add 330 Ω resistor',
                      'Insert red LED',
                      'Connect ground',
                      'Disconnect ground',
                    ][step]
                  }
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
