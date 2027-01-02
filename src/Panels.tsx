import { desktop, browserCompiler } from './desktop'
import { PortPanel } from './PortPanel'
import { portSpec } from './ports'
import { SegmentPanel } from './SegmentPanel'
import { displayType } from './segments'
import { extraBehavior } from './behavior'
import { adjustment, parameter, defaultModel } from './electronics'
import { controllerType, controllers } from './controllers'
import { regulator, automatic } from './regulators'
import { compactDriver, autoBridge } from './blockSignals'
import { matrixName } from './matrix'
import { stepperDriver, stepperReady } from './stepper'
import { BusPanel } from './BusPanel'
import { chip, type BusFrame } from './bus'
import { Terminals, type WiringProps } from './Terminals'
import { Inventory } from './Inventory'
import { family, terminal, type Block } from './blocks'
import { normalizePart, type Reference } from './inventory'
import { isLogic, logicLevel, pinout, type Logic } from './logic'
import { useEffect, useRef, useState } from 'react'
import {
  Cpu,
  X,
  Search,
  RotateCcw,
  Library,
  Plus,
  Check,
  ArrowLeftRight,
  Lightbulb,
  Cable,
  Waves,
  Wind,
  ThermometerSun,
  Joystick,
  Sun,
  FlipHorizontal,
  SlidersHorizontal,
  CircleDot,
  Cog,
  Fan,
  FileCode2,
  Trash2,
  Download,
} from 'lucide-react'
import {
  allowed,
  boards,
  catalog,
  dependencies,
  describes,
  gpio,
  isAnalog,
  isBasic,
  isContact,
  digitalInput,
  analogFraction,
  ntcOhms,
  isDHT,
  isMotor,
  isMQ,
  models,
  required,
  signalNames,
  type Device,
  type Target,
  type Model,
  type Motion,
} from './hardware'
import type { Kind } from './circuit'

export async function api(path: string, body = '', signal?: AbortSignal) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
    signal,
  })
  const text = await res.text()
  if (!res.ok) throw Error(text.slice(0, 2400) || 'Start Simtronix with the local compiler to continue.')
  return text
}
function GateGuide({ model }: { model: Logic }) {
  const width = pinout(model).gates[0].inputs.length
  const part = model.startsWith('CD') ? model + 'B' : 'SN' + model
  return (
    <details className="gateGuide">
      <summary>Truth table & datasheet</summary>
      <table>
        <thead>
          <tr>
            <th>Row</th>
            {'ABC'
              .slice(0, width)
              .split('')
              .map((n) => (
                <th key={n}>{n}</th>
              ))}
            <th>Y</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 1 << width }, (_, row) => {
            const bits = row.toString(2).padStart(width, '0').split('')
            return (
              <tr key={row}>
                <td>{row}</td>
                {bits.map((bit, i) => (
                  <td key={i}>{bit}</td>
                ))}
                <td>
                  {Number(
                    logicLevel(
                      model,
                      bits.map((v) => v === '1'),
                    ),
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <a
        href={'https://www.ti.com/lit/ds/symlink/' + part.toLowerCase() + '.pdf'}
        target="_blank"
        rel="noreferrer"
      >
        TI {part} datasheet ↗
      </a>
    </details>
  )
}
export function Parts({
  saved,
  inspect,
  place,
  add,
  choose,
  close,
}: {
  add: (m: Model) => void
  saved?: Block[]
  inspect: (id: string) => void
  place: (item: Reference) => void
  choose: (m: Kind, color?: string) => void
  close: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [view, setView] = useState('Bench')
  const [query, search] = useState(''),
    [group, setGroup] = useState('All')
  const term = normalizePart(query)
  const match = (s: string) => normalizePart(s).includes(term)
  const basic = [
    ['LED', 'led', Lightbulb],
    ['Resistor', 'resistor', ArrowLeftRight],
    ['Jumper wire', 'wire', Cable],
  ] as const
  const list = models.filter(
    (m) =>
      match(m + describes[m] + (m === 'IR line sensor' ? 'infrared line follower tcrt5000' : '')) &&
      (group === 'All' ||
        (group === 'Logic'
          ? isLogic(m)
          : group === 'Basics'
            ? isBasic(m)
            : group === 'Motors'
              ? isMotor(m)
              : !isLogic(m) &&
                !isMotor(m) &&
                m !== 'RGB LED' &&
                ![
                  'Joystick',
                  'Potentiometer',
                  'Pushbutton',
                  'Toggle switch SPST',
                  'Rocker switch SPST',
                  'Emergency stop NC',
                ].includes(m))),
  )
  const base = basic.filter(([n]) => (group === 'All' || group === 'Basics') && match(n))
  const fallback = view === 'Bench' && group === 'All' && !!term && !list.length && !base.length
  return (
    <div className="menu parts catalog" onKeyDown={(event) => {
      if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
      const fromSearch = event.target === input.current
      if (fromSearch && event.key === 'Escape' && query) {
        event.stopPropagation()
        search('')
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const results = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.choices button'))
      const index = results.indexOf(event.target as HTMLButtonElement)
      if (!results.length || (!fromSearch && index < 0)) return
      event.preventDefault()
      if (event.key === 'ArrowDown') results[Math.min(index + 1, results.length - 1)].focus()
      else if (index === 0) input.current?.focus()
      else results[index < 0 ? results.length - 1 : index - 1].focus()
    }}>
      <div className="row">
        <b>Add parts</b>
        <button title="Close parts" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inventoryTabs">
        {['Bench', 'Catalog', 'Custom I/O', ...(saved?.length ? ['On bench'] : [])].map((tab) => (
          <button
            key={tab}
            aria-pressed={tab === view}
            onClick={() => {
              setView(tab)
              if (tab === 'On bench') search('')
            }}
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="search">
        <Search />
        <input
          autoFocus
          ref={input}
          aria-label="Search parts"
          placeholder={
            view === 'Custom I/O' ? 'Search 14,131 source names or IDs' : 'Search parts or model numbers'
          }
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {query && (
          <button aria-label="Clear parts search" onClick={() => {
            search('')
            input.current?.focus()
          }}><X /></button>
        )}
      </div>
      {view !== 'Bench' || fallback ? (
        <Inventory
          fallback={fallback}
          query={query}
          place={place}
          docs={view === 'Custom I/O'}
          saved={view === 'On bench' ? saved : undefined}
          inspect={inspect}
          add={add}
          choose={choose}
        />
      ) : (
        <>
          <div className="filters">
            {['All', 'Basics', 'Sensors', 'Motors', 'Logic'].map((s) => (
              <button key={s} aria-pressed={s === group} className={s === group ? 'active' : ''} onClick={() => setGroup(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="choices" key={group + term}>
            {base.map(([name, id, Icon]) => (
              <button key={id} onClick={() => choose(id)}>
                <Icon />
                {name}
              </button>
            ))}
            {list.map((m) => {
              const Icon = isLogic(m)
                ? Cpu
                : m === 'Joystick'
                  ? Joystick
                  : m === 'Photoresistor'
                    ? Sun
                    : m === 'RGB LED'
                      ? Lightbulb
                      : m === 'Limit switch' || isContact(m)
                        ? FlipHorizontal
                        : m === 'Pushbutton'
                          ? CircleDot
                          : m === 'Potentiometer'
                            ? SlidersHorizontal
                            : m === 'IR line sensor'
                              ? Waves
                              : m === 'HC-SR04'
                                ? Waves
                                : isMQ(m)
                                  ? Wind
                                  : isMotor(m)
                                    ? m === 'SG90'
                                      ? Cog
                                      : Fan
                                    : ThermometerSun
              return (
                <button key={m} onClick={() => add(m)}>
                  <Icon />
                  <span>
                    {m}
                    <small>{describes[m]}</small>
                  </span>
                  <Plus />
                </button>
              )
            })}
            {!list.length && !base.length && (
              <div className="partEmpty">
                <p role="status">No matches in {group}.</p>
                <button className="moreParts" onClick={() => setGroup('All')}>Search all groups</button>
                <button className="moreParts" onClick={() => setView('Catalog')}>Search Catalog</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
export function Libraries({
  target,
  devices,
  code,
  close,
}: {
  target: Target
  devices: Device[]
  code: string
  close: () => void
}) {
  const hosted = browserCompiler || !!document.documentElement.dataset.hosted
  const [installed, setInstalled] = useState<Record<string, string>>({}),
    [pending, installing] = useState(''),
    [error, setError] = useState(''),
    [q, search] = useState('')
  const [filter, setFilter] = useState('All')
  const needed = required(target, devices, code)
  const list = catalog
    .filter((l) => !l.board || l.board === target)
    .filter((l) => (l.name + l.about + l.header).toLowerCase().includes(q.toLowerCase()))
    .filter(
      (l) =>
        filter === 'All' || (filter === 'Required' ? needed.includes(l.name) : Boolean(installed[l.name])),
    )
    .sort((a, b) => Number(needed.includes(b.name)) - Number(needed.includes(a.name)))
  const missing = needed.filter((n) => !installed[n])
  useEffect(() => {
    if (browserCompiler) return
    api('libraries')
      .then((text) => setInstalled(JSON.parse(text)))
      .catch(() => setError('Library status unavailable. Start the local Simtronix server.'))
  }, [])
  async function install(names: string[]) {
    installing(names.join(' · '))
    setError('')
    try {
      setInstalled(JSON.parse(await api('install', names.join('\n'))))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      installing('')
    }
  }
  const builtin = [
    'Arduino GPIO, PWM and Serial',
    ...(target === 'esp32' ? ['WiFi, BLE, SPI and Wire'] : ['SPI and Wire']),
    ...(devices.some((d) => d.model === 'HC-SR04') ? ['HC-SR04 uses pulseIn()'] : []),
    ...(devices.some((d) => isAnalog(d.model)) ? ['Analog sensors use analogRead()'] : []),
  ]
  return (
    <div className="library">
      <div className="heading">
        <Library className="panelIcon" />
        Libraries
        <div className="spacer" />
        <button title="Back to sketch" onClick={close}>
          <X />
        </button>
      </div>
      <div className="libraryBody">
        <strong>{boards[target]}</strong>
        <p>
          Simulation uses built-in models. {hosted ? (desktop ? 'The desktop compiler checks the simulator API. Hardware verification needs a board toolchain.' : 'The browser WebAssembly compiler checks the simulator API on your device. Hardware verification needs a board toolchain.') : 'Install the listed libraries to verify the sketch against the real board core.'}
        </p>
        <label className="search">
          <Search size={17} />
          <input
            value={q}
            placeholder="Search libraries or headers"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="filters">
          {(browserCompiler ? ['All', 'Required'] : ['All', 'Required', 'Installed']).map((s) => (
            <button key={s} className={filter === s ? 'active' : ''} onClick={() => setFilter(s)}>
              {s}
              {s === 'Required' ? ' ' + needed.length : ''}
            </button>
          ))}
        </div>
        {filter !== 'Installed' && !q && (
          <div className="builtin">
            <b>
              <Check size={16} />
              Included in the board core
            </b>
            <small>{builtin.join(' · ')}</small>
          </div>
        )}
        {!hosted && missing.length > 1 && (
          <button disabled={!!pending} className="installAll" onClick={() => install(missing)}>
            <Download size={16} />
            Install required ({missing.length})
          </button>
        )}
        {error && <p className="error">{error}</p>}
        {pending && <p>Installing {pending}…</p>}
        {list.map((l) => (
          <section className="libItem" key={l.name}>
            <div className="row">
              <b>{l.name}</b>
              <small>{installed[l.name] || l.version}</small>
            </div>
            <p>{l.about}</p>
            <code>{'#include <' + l.header + '>'}</code>
            {l.depends && (
              <small>
                Also installs{' '}
                {l.depends
                  .map((name) => name + ' ' + catalog.find((dep) => dep.name === name)?.version)
                  .join(', ')}
              </small>
            )}
            <div className="row">
              <span className={needed.includes(l.name) ? 'required' : ''}>
                {needed.includes(l.name) ? 'Required for this project' : 'Optional'}
              </span>
              {installed[l.name] ? (
                <span className="installed">
                  <Check size={14} /> Installed
                </span>
              ) : hosted ? <small>Hardware library</small> : (
                <button disabled={!!pending} onClick={() => install(dependencies([l.name]))}>
                  <Download size={15} />
                  Install
                </button>
              )}
            </div>
          </section>
        ))}
        {!list.length && (
          <p>
            {filter === 'Required' && !needed.length
              ? 'This project needs no additional libraries.'
              : 'No matching libraries.'}
          </p>
        )}
        <small>
          {hosted ? (desktop ? 'Simulation headers are bundled with the desktop app.' : 'Simulation headers run in your browser with no server compiler.') : 'Installs stay in Simtronix on this computer. Your Arduino IDE library folder is unchanged.'}
        </small>
      </div>
    </div>
  )
}

export function Inspector({
  device: d,
  target,
  used,
  change,
  remove,
  example,
  libraries,
  close,
  motion,
  rpm,
}: {
  device: Device
  target: Target
  used: Set<string>
  change: (d: Device, live: boolean) => void
  remove: () => void
  example: () => void
  libraries: () => void
  close: () => void
  motion: Motion
  rpm: Motion
}) {
  const m = d.model
  function stick(e: React.PointerEvent<HTMLDivElement>) {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    const percent = (v: number) => Math.max(0, Math.min(100, Math.round(100 * v)))
    change(
      { ...d, value: percent((e.clientX - left) / width), axisY: percent((e.clientY - top) / height) },
      true,
    )
  }
  const control = (
    key: 'value' | 'humidity' | 'axisY',
    title: string,
    min: number,
    max: number,
    unit: string,
    step = 1,
  ) => (
    <label className="range">
      <span>
        {title}
        <strong>
          {d[key] ?? 50} {unit}
        </strong>
      </span>
      <input
        type="range"
        aria-label={title}
        min={min}
        max={max}
        step={step}
        value={d[key] ?? 50}
        onChange={(e) => change({ ...d, [key]: Number(e.target.value) }, true)}
      />
    </label>
  )
  return (
    <div className="menu inspector device">
      <div className="row">
        <b>{m}</b>
        <button aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      <small>{describes[m]}</small>
      {isLogic(m) && (
        <small>
          Pin 7 GND · Pin 14 {target === 'uno' ? '5 V' : '3.3 V'}
          <br />
          Drive the gate inputs digitally. Read Y on a board input. Generate a sketch to cycle every row.
        </small>
      )}
      {isLogic(m) && <GateGuide model={m} />}
      {m === 'Analog sensor' && control('value', 'Signal level', 0, 100, '%')}
      {m === 'NTC 10K 3950' && (
        <>
          {control('value', 'Temperature', -40, 125, '°C', 0.1)}
          <small>
            10 kΩ pull-up · NTC to GND
            <br />
            {Math.round(ntcOhms(d.value)).toLocaleString('en-US')} Ω ·{' '}
            {(analogFraction(d, target) * (target === 'uno' ? 5 : 3.3)).toFixed(3)} V
          </small>
        </>
      )}
      {isContact(m) && (
        <>
          <small>Input pull-up · {digitalInput(d) ? 'Open · HIGH' : 'Closed · LOW'}</small>
          <button
            className={'pressControl ' + (d.pressed ? 'active' : '')}
            aria-pressed={!!d.pressed}
            onClick={() => change({ ...d, pressed: !d.pressed }, true)}
          >
            <FlipHorizontal />
            {m === 'Emergency stop NC'
              ? d.pressed
                ? 'Reset stop'
                : 'Trip stop'
              : m === 'Reed switch'
                ? d.pressed
                  ? 'Move magnet away'
                  : 'Bring magnet near'
                : d.pressed
                  ? 'Switch off'
                  : 'Switch on'}
          </button>
        </>
      )}
      {m === 'Potentiometer' && control('value', 'Knob position', 0, 100, '%')}
      {m === 'Photoresistor' && control('value', 'Light level', 0, 100, '%')}
      {m === 'IR line sensor' && (
        <>
          {control('value', 'Reflectance', 0, 100, '%')}
          <small>{d.value < 50 ? 'Dark line · LOW' : 'Light surface · HIGH'}</small>
        </>
      )}
      {m === 'Joystick' && (
        <>
          <div
            className="stickPad"
            aria-label="Joystick pad"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              stick(e)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) stick(e)
            }}
            onLostPointerCapture={() => change({ ...d, value: 50, axisY: 50 }, true)}
          >
            <span style={{ left: d.value + '%', top: (d.axisY ?? 50) + '%' }} />
          </div>
          <small className="stickValues">
            X {d.value}% · Y {d.axisY ?? 50}%
          </small>
          <div className="stickSliders">
            {control('value', 'X axis', 0, 100, '%')}
            {control('axisY', 'Y axis', 0, 100, '%')}
          </div>
        </>
      )}
      {(m === 'Pushbutton' || m === 'Limit switch' || m === 'Joystick') && (
        <button
          className={'pressControl ' + (d.pressed ? 'active' : '')}
          aria-pressed={!!d.pressed}
          onPointerDown={(e) => {
            if (m === 'Limit switch') return
            e.currentTarget.setPointerCapture(e.pointerId)
            change({ ...d, pressed: true }, true)
          }}
          onLostPointerCapture={() => {
            if (m !== 'Limit switch') change({ ...d, pressed: false }, true)
          }}
          onClick={() => {
            if (m === 'Limit switch') change({ ...d, pressed: !d.pressed }, true)
          }}
          onKeyDown={(e) => {
            if (m !== 'Limit switch' && [' ', 'Enter'].includes(e.key)) {
              e.preventDefault()
              change({ ...d, pressed: true }, true)
            }
          }}
          onKeyUp={(e) => {
            if (m !== 'Limit switch' && [' ', 'Enter'].includes(e.key)) change({ ...d, pressed: false }, true)
          }}
          onBlur={() => {
            if (m !== 'Limit switch' && d.pressed) change({ ...d, pressed: false }, true)
          }}
        >
          <CircleDot size={17} />
          {m === 'Limit switch'
            ? d.pressed
              ? 'Release lever'
              : 'Trip lever'
            : d.pressed
              ? 'Pressed · LOW'
              : 'Hold to press'}
        </button>
      )}
      {m === 'RGB LED' && (
        <div className="rgbValue">
          <i style={{ backgroundColor: '#' + (motion[d.id] || 0).toString(16).padStart(6, '0') }} />#
          {(motion[d.id] || 0).toString(16).padStart(6, '0').toUpperCase()}
        </div>
      )}
      {m === 'HC-SR04' && control('value', 'Distance', 2, 400, 'cm')}
      {(isDHT(m) || m === 'LM35') &&
        control(
          'value',
          'Temperature',
          m === 'DHT22' ? -40 : 0,
          m === 'DHT22' ? 80 : m === 'LM35' ? 150 : 50,
          '°C',
          m === 'DHT11' ? 1 : 0.1,
        )}
      {isDHT(m) &&
        control(
          'humidity',
          'Humidity',
          m === 'DHT11' ? 20 : 0,
          m === 'DHT11' ? 90 : 100,
          '%',
          m === 'DHT11' ? 1 : 0.1,
        )}
      {isMQ(m) && (
        <>
          {control('value', 'Analog level', 0, 100, '%')}
          <small>
            Raw ADC {Math.round(((target === 'esp32' ? 4095 : 1023) * d.value) / 100)} · Uncalibrated
          </small>
        </>
      )}
      {m === 'DC motor' && control('value', 'Shaft load', 0, 100, '%')}
      {isMotor(m) && (
        <strong className="reading">
          {m === 'DC motor'
            ? Math.round(rpm[d.id] || 0) + ' rpm'
            : Math.round(motion[d.id] ?? (m === 'SG90' ? 90 : 0)) + '°'}
        </strong>
      )}
      <div className="pinGrid">
        {signalNames(m).map((name, i) => (
          <label key={name}>
            {name}
            <select
              aria-label={name + ' pin'}
              value={d.pins[i]}
              onChange={(e) =>
                change({ ...d, pins: d.pins.map((n, j) => (j === i ? Number(e.target.value) : n)) }, false)
              }
            >
              {allowed(m, target, i)
                .filter((n) => n === d.pins[i] || !used.has(gpio(n, target)))
                .map((n) => (
                  <option key={n} value={n}>
                    {gpio(n, target)}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      {d.bends?.some(Boolean) && (
        <button onClick={() => change({ ...d, bends: undefined }, false)}>
          <RotateCcw />
          Reset wire bends
        </button>
      )}
      <small>
        Virtual power & ground
        {target === 'esp32' && (isMQ(m) || m === 'HC-SR04') ? ' · Assumes a level shifter to 3.3 V' : ''}
      </small>
      <button onClick={example}>
        <FileCode2 />
        Generate project sketch
      </button>
      <button onClick={libraries}>
        <Library />
        View libraries
      </button>
      <button onClick={remove}>
        <Trash2 />
        Remove
      </button>
    </div>
  )
}

function loadReading(b: Block, { meter, circuit }: WiringProps) {
  const a = meter.read(terminal(b, 0)),
    z = meter.read(terminal(b, 1))
  if (a === 'Conflict' || z === 'Conflict') return 'Conflict'
  if (typeof a !== 'number' || typeof z !== 'number') {
    const wired = [0, 1].every((i) =>
      circuit.parts.some((p) => p.a === terminal(b, i) || p.b === terminal(b, i)),
    )
    return wired ? 'No drive' : 'Connect both terminals'
  }
  const v = a - z,
    volts = v.toFixed(2) + ' V'
  if (family(b) !== 'motor') return volts
  return volts + ' · ' + (Math.abs(v) < 0.01 ? 'Stopped' : v > 0 ? 'Forward' : 'Reverse')
}

function MotorReadings({ block, wiring }: { block: Block; wiring: WiringProps }) {
  const { circuit, meter } = wiring
  const blocks = circuit.blocks ?? []
  const net = (b: Block, i: number) => meter.net(terminal(b, i))
  const drivers =
    family(block) === 'driver'
      ? [block]
      : blocks.filter((b) => family(b) === 'driver' && [0, 1].some((i) => net(block, i) === net(b, 0)))
  return drivers.map((driver) => {
    const vm = meter.read(terminal(driver, 0))
    return (
      <div className="motorReadings" key={driver.id}>
        <b>
          {driver.id} · Motor supply <span>{typeof vm === 'number' ? vm.toFixed(2) + ' V' : vm}</span>
        </b>
        {[5, 10].map((out) => {
          const motor = blocks.find(
            (b) =>
              family(b) === 'motor' &&
              [0, 1].some((i) => net(b, i) === net(driver, out) && net(b, 1 - i) === net(driver, out + 1)),
          )
          if (!motor) return null
          return (
            <div key={out}>
              {motor.id} · Motor {out === 5 ? 'A' : 'B'}
              <span>{loadReading(motor, wiring)}</span>
            </div>
          )
        })}
      </div>
    )
  })
}

export function BlockInspector({
  canActivate,
  steps,
  bus,
  block: b,
  wiring,
  example,
  target,
  change,
  remove,
  close,
}: {
  steps: number
  bus?: BusFrame
  block: Block
  canActivate: boolean
  wiring: WiringProps
  example: () => void
  target: Target
  change: (b: Block, live: boolean) => void
  remove: () => void
  close: () => void
}) {
  const [pinError, setPinError] = useState('')
  const [pins, setPins] = useState(b.pins.join(' '))
  const [note, setNote] = useState(b.note)
  useEffect(() => setPins(b.pins.join(' ')), [b.pins])
  useEffect(() => setNote(b.note), [b.note])
  const kind = family(b)
  const rail = regulator(b)
  const adjust = adjustment(b)
  const wheelEncoder =
    wiring.circuit.course && ['U6', 'U7'].includes(b.id) && b.name === 'Rotary Encoder Knob with Push Button'
  const model = wheelEncoder
    ? '20 pulses per turn. Wire DT to a spare input. When CLK rises, DT is high going forward and low in reverse.'
    : extraBehavior(b)
  const current = controllerType(wiring.circuit.blocks?.find((x) => x.id === wiring.circuit.controller))
  const supply = current ? controllers[current].rail : target === 'uno' ? 5 : 3.3
  const state = (value: number, live = true) => change({ ...b, state: value }, live)
  const drive = b.drive[0] ?? 0
  const read = (i: number) => wiring.meter.read(terminal(b, i))
  const analogVolts = b.name.startsWith('Pressure Transducer')
    ? 0.5 + b.state * 0.04
    : (supply * b.state) / 100
  return (
    <div className="menu inspector device blockInspector">
      <div className="row">
        <b>{b.name}</b>
        <button aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      <small>
        {b.id} ·{' '}
        {kind === 'io'
          ? 'Editable I/O'
          : kind === 'bread'
            ? 'Breadboard'
            : kind === 'note'
              ? 'Label'
              : 'Pin model'}{' '}
        · {b.pins.length} terminals
      </small>
      {portSpec(b) && <PortPanel block={b} wiring={wiring} bus={bus} change={change} />}
      <SegmentPanel block={b} read={read} />
      {controllerType(b) && canActivate && (
        <button
          className="pressControl"
          onClick={() =>
            wiring.rewire({
              ...wiring.circuit,
              controller: wiring.circuit.controller === b.id ? undefined : b.id,
            })
          }
        >
          {wiring.circuit.controller === b.id ? 'Use main board' : 'Run sketch here'}
        </button>
      )}
      {wiring.circuit.controller === b.id && (
        <p>
          Active controller · GPIO, 10-bit ADC, averaged PWM and Serial. The main board is idle. Power rails
          are implicit.
        </p>
      )}
      {(chip(b) || b.name === matrixName) && <BusPanel block={b} wiring={wiring} bus={bus} change={change} />}
      {stepperDriver(b.name) && !b.path && (
        <>
          <div className="stepperReading">
            <div style={{ transform: 'rotate(' + steps * 1.8 + 'deg)' }} />
            <span>
              <strong>{(steps * 1.8).toFixed(1)}°</strong> · {steps} full steps
            </span>
          </div>
          <small>
            {stepperReady(b, wiring.circuit, wiring.meter)} · 200 steps/rev. Simulated VIO and two mode pins.
            Commanded angle excludes missed steps.
          </small>
        </>
      )}
      {rail &&
        (automatic(b) ? (
          <>
            <strong className="reading">
              OUT · {typeof read(2) === 'number' ? Number(read(2)).toFixed(2) + ' V' : read(2)}
            </strong>
            <small>
              {rail.out} V regulator · Use {rail.min}–{rail.max} V on IN with a shared ground. Outside this
              modeled range the output is released.
            </small>
            <small>{wiring.meter.faults.find((f) => f.pin.startsWith(b.id + ':'))?.message}</small>
          </>
        ) : (
          <small>
            Manual I/O active. Restore the original pin labels and release all drives to model this regulator.
          </small>
        ))}
      {compactDriver(b.name) && !b.path && (
        <p>
          {autoBridge(b)
            ? 'Connect VM and shared GND. Drive each IN pair to control its OUT pair. PWM uses average voltage. Current limits and protection are omitted.'
            : 'Manual I/O active. Restore the original pin labels and release all drives to simulate this bridge.'}
        </p>
      )}
      {b.component && (
        <small>
          Verified {b.component.model} · v{b.component.version} · {b.component.rows.length} combinations
          checked. Connect VCC, GND and all inputs. Release manual drives for automatic output.
        </small>
      )}
      {kind === 'io' &&
        wiring.circuit.controller !== b.id &&
        !b.component &&
        !rail &&
        !displayType(b) &&
        !portSpec(b) &&
        (!compactDriver(b.name) || b.path) &&
        !chip(b) &&
        b.name !== matrixName &&
        !stepperDriver(b.name) && (
          <small>
            {model
              ? defaultModel(b)
                ? model
                : 'Manual I/O active. Restore the original pin labels and release all drives to enable this model.'
              : 'Monitor signals or drive pins manually. Device firmware and bus protocols are not simulated.'}
          </small>
        )}
      {wheelEncoder && defaultModel(b) && (
        <strong className="reading">
          {[0, 1].map((i) => {
            const value = wiring.meter.describe(terminal(b, i)).value
            return b.pins[i] + ' ' + (typeof value === 'number' ? value.toFixed(1) + ' V' : value)
          }).join(' · ')}
        </strong>
      )}
      {b.path && (
        <a
          className="blockDocs"
          href={'https://docs.cirkitdesigner.com/component/' + b.path}
          target="_blank"
          rel="noreferrer"
        >
          Check source pinout ↗
        </a>
      )}
      {(kind === 'motor' || kind === 'load') && <strong className="reading">{loadReading(b, wiring)}</strong>}
      {kind === 'lights' && (
        <div className="lightStrip">
          {['Red', 'Yellow', 'Green'].map((name, i) => {
            const v = read(i),
              g = read(3),
              on = typeof v === 'number' && typeof g === 'number' && v - g >= 2
            return (
              <span key={name}>
                <i style={{ background: on ? ['#ed362d', '#ffc107', '#21b35b'][i] : '#dadbdc' }} />
                {name} {on ? 'on' : 'off'}
              </span>
            )
          })}
        </div>
      )}
      {kind === 'digital' && (
        <>
          <small>
            {b.state ? 'HIGH' : 'LOW'} · {(b.state ? supply : 0).toFixed(1)} V
          </small>
          <button
            className={'pressControl ' + (b.state ? 'active' : '')}
            aria-pressed={!!b.state}
            onClick={() => state(b.state ? 0 : 1)}
          >
            <SlidersHorizontal />
            {b.state ? 'Drive LOW' : 'Drive HIGH'}
          </button>
        </>
      )}
      {defaultModel(b) && /^(Micro USB|USB-C) Breakout/.test(b.name) && (
        <button className="pressControl" aria-pressed={!!b.state} onClick={() => state(1 - b.state)}>
          {b.state ? 'Disconnect USB' : 'Connect USB power'}
        </button>
      )}
      {defaultModel(b) &&
        b.name.startsWith('Rotary Encoder') &&
        !wheelEncoder && (
          <button className="pressControl" aria-pressed={!!b.state} onClick={() => state(1 - b.state)}>
            {b.state ? 'Release knob' : 'Press knob'}
          </button>
        )}
      {defaultModel(b) && b.name === 'Grove - Electromagnet' && (
        <strong className="reading">
          {typeof read(0) === 'number' &&
          Number(read(0)) >= 3 &&
          Number(read(0)) <= 5.5 &&
          read(1) === 0 &&
          Number(read(2)) >= 2
            ? 'Magnet on'
            : 'Magnet off'}
        </strong>
      )}
      {defaultModel(b) && b.name === 'Servo' && (
        <strong className="reading">{bus?.lcd[b.id] ?? 'Waiting for pulse'}</strong>
      )}
      {adjust &&
        !wheelEncoder && (
          <label className="range">
            <span>
              {adjust.label}
              <strong>{parameter(b)}</strong>
            </span>
            <input
              type="range"
              aria-label={adjust.label}
              min={adjust.min}
              max={adjust.max}
              step={adjust.step}
              value={parameter(b)}
              onChange={(e) => change({ ...b, setting: Number(e.target.value) }, true)}
            />
          </label>
        )}
      {kind === 'analog' && (
        <>
          <label className="range">
            <span>
              Signal level
              <strong>
                {b.state}% · {analogVolts.toFixed(2)} V
              </strong>
            </span>
            <input
              type="range"
              aria-label="Signal level"
              min={0}
              max={100}
              step={1}
              value={b.state}
              onChange={(e) => state(Number(e.target.value))}
            />
          </label>
        </>
      )}
      {(kind === 'switch' || kind === 'spdt') && (
        <button
          className={'pressControl ' + (b.state ? 'active' : '')}
          aria-pressed={!!b.state}
          onClick={() => state(b.state ? 0 : 1)}
        >
          <FlipHorizontal />
          {kind === 'spdt'
            ? b.state
              ? 'COM connected to B'
              : 'COM connected to A'
            : b.state
              ? 'Contact closed'
              : 'Contact open'}
        </button>
      )}
      {kind === 'driver' && (
        <button
          className={'pressControl ' + (b.state ? 'active' : '')}
          aria-pressed={!!b.state}
          onClick={() => state(b.state ? 0 : 1)}
        >
          <Cable /> {b.state ? 'Wired power required' : 'Implicit logic power'}
        </button>
      )}
      {(kind === 'switch' || kind === 'driver') && <MotorReadings block={b} wiring={wiring} />}
      {kind === 'dip' && (
        <div className="matrixKeys">
          {Array.from({ length: b.pins.length / 2 }, (_, i) => (
            <button
              key={i}
              title={'Switch ' + (i + 1)}
              aria-label={'Toggle switch ' + (i + 1)}
              aria-pressed={!!(b.state & (1 << i))}
              style={{ backgroundColor: b.state & (1 << i) ? '#2563eb' : '#d6d5d4' }}
              onClick={() => state(b.state ^ (1 << i))}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
      {kind === 'keypad' && (
        <>
          <small>
            {b.state ? 'Key ' + b.state + ' pressed' : 'No key pressed'} · row{' '}
            {b.state ? Math.floor((b.state - 1) / 4) + 1 : '—'} · column{' '}
            {b.state ? ((b.state - 1) % 4) + 1 : '—'}
          </small>
          <div className="matrixKeys">
            {Array.from({ length: 16 }, (_, i) => (
              <button
                key={i}
                aria-label={'Press key ' + (i + 1)}
                aria-pressed={b.state === i + 1}
                style={{ backgroundColor: b.state === i + 1 ? '#2563eb' : '#d6d5d4' }}
                onClick={() => state(b.state === i + 1 ? 0 : i + 1)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <button className="pressControl" onClick={() => state(0)}>
            <X />
            Release key
          </button>
        </>
      )}
      {kind === 'source' && (
        <label className="range">
          <span>
            Supply voltage
            <strong>{drive.toFixed(1)} V</strong>
          </span>
          <input
            type="range"
            aria-label="Supply voltage"
            min={0}
            max={24}
            step={0.1}
            value={drive}
            onChange={(e) =>
              change(
                {
                  ...b,
                  drive: b.drive.map((v, i) => (i === 0 ? Number(e.target.value) : v)),
                },
                true,
              )
            }
          />
        </label>
      )}
      {b.pins.length > 0 && <Terminals block={b} change={change} {...wiring} />}
      {kind === 'io' && !b.component && wiring.circuit.controller !== b.id && (
        <label>
          Terminal names
          <input
            aria-label="Terminal names"
            value={pins}
            onChange={(e) => setPins(e.target.value)}
            onBlur={() => {
              const next = pins.trim().split(/\s+/).filter(Boolean)
              setPinError('')
              if (!next.length || next.length > 96 || next.some((name) => name.length > 20)) {
                setPinError('Enter 1–96 pin names, up to 20 characters each.')
                setPins(b.pins.join(' '))
                return
              }
              const removed = new Set(b.pins.map((_, i) => terminal(b, i)).slice(next.length))
              if (wiring.circuit.parts.some((p) => removed.has(p.a) || removed.has(p.b))) {
                setPinError('Disconnect the affected terminals before removing them.')
                setPins(b.pins.join(' '))
                return
              }
              if (next.join(' ') !== b.pins.join(' '))
                change({ ...b, pins: next, drive: next.map((_, i) => b.drive[i] ?? null) }, false)
            }}
          />
        </label>
      )}
      {pinError && <small role="alert">{pinError}</small>}
      {(kind === 'note' || kind === 'io') && (
        <label>
          {kind === 'note' ? 'Comment' : 'Note'}
          <input
            aria-label={kind === 'note' ? 'Comment' : 'Note'}
            maxLength={160}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              if (note !== b.note) change({ ...b, note }, portSpec(b)?.kind === 'radio')
            }}
          />
        </label>
      )}
      {kind === 'driver' && (
        <small>
          {b.state
            ? 'Wire both supplies and join all grounds to the controller.'
            : 'Connect motor power and GND. Select wired power to check logic voltage and common ground.'}{' '}
          PWM on enable sets average output voltage.{b.pins[13] === 'STBY' && ' Drive STBY HIGH to run.'}
        </small>
      )}
      {kind === 'relay' && <small>Contacts switch when IN is driven HIGH (at least 2 V).</small>}
      {kind === 'bread' && <small>Five-hole vertical strips share each terminal net.</small>}
      {kind === 'note' && <small>Labels are placed on the bench and saved with the project.</small>}
      {b.pins.length > 0 && (
        <button onClick={example}>
          <FileCode2 />
          Generate project sketch
        </button>
      )}
      <button onClick={remove}>
        <Trash2 />
        Remove
      </button>
    </div>
  )
}
