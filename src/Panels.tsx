import { Inventory } from './Inventory'
import { normalizePart, type Planned } from './inventory'
import { isLogic, logicLevel, pinout, type Logic } from './logic'
import { useEffect, useState } from 'react'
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
  planned,
  change,
  add,
  choose,
  close,
}: {
  add: (m: Model) => void
  planned: Planned[]
  change: (items: Planned[]) => void
  choose: (m: Kind, color?: string) => void
  close: () => void
}) {
  const [view, setView] = useState('Bench')
  const [query, search] = useState(''),
    [group, setGroup] = useState('All')
  const match = (s: string) => normalizePart(s).includes(normalizePart(query))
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
  return (
    <div className="menu parts catalog">
      <div className="row">
        <b>Add parts</b>
        <button title="Close parts" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inventoryTabs">
        {['Bench', 'Catalog', 'List'].map((tab) => (
          <button
            key={tab}
            aria-pressed={tab === view}
            onClick={() => {
              setView(tab)
              if (tab === 'List') search('')
            }}
          >
            {tab}
            {tab === 'List' && planned.length > 0 ? ' (' + planned.length + ')' : ''}
          </button>
        ))}
      </div>
      <label className="search">
        <Search />
        <input
          autoFocus
          aria-label="Search parts"
          placeholder={
            view === 'Bench'
              ? `Search ${models.length + basic.length} bench parts`
              : view === 'Catalog'
                ? 'Search names or part numbers'
                : 'Search planned parts'
          }
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {view !== 'Bench' ? (
        <Inventory
          query={query}
          planned={planned}
          change={change}
          onlyList={view === 'List'}
          add={add}
          choose={choose}
        />
      ) : (
        <>
          <div className="filters">
            {['All', 'Basics', 'Sensors', 'Motors', 'Logic'].map((s) => (
              <button key={s} className={s === group ? 'active' : ''} onClick={() => setGroup(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="choices">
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
              <button className="moreParts" onClick={() => setView('Catalog')}>
                No bench matches. Search Catalog →
              </button>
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
          Simulation uses built-in models. Install the listed libraries to verify the sketch against the real
          board core.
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
          {['All', 'Required', 'Installed'].map((s) => (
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
        {missing.length > 1 && (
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
              ) : (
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
          Installs stay in Simtronix on this computer. Your Arduino IDE library folder is unchanged.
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
