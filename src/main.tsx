import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Check,
  Undo2,
  Redo2,
  Play,
  Settings,
  Plus,
  MousePointer2,
  Hand,
  Spline,
  Trash2,
  Minus,
  Maximize,
  CodeXml,
  Download,
  Terminal,
  Maximize2,
  Minimize2,
  CornerDownLeft,
  Clock3,
  Pause,
  Square,
  X,
  RotateCcw,
  FileCode2,
  MoreVertical,
  FolderOpen,
  PanelRight,
  Library,
  Cpu,
  FilePlus2,
  Box,
  ArrowLeftRight,
  CheckCheck,
  Compass,
  Info,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import './style.css'
import blink from './blink.ino?raw'
import firmware from './blink.hex?raw'
import { evaluate, start, holes, boardPins, label, type Circuit, type Part } from './circuit'
import type { Engine, Tool } from './scene'
import {
  boards,
  models,
  createDevice,
  sketch,
  signalNames,
  allowed,
  gpio,
  required,
  type Target,
  type Device,
  type Model,
  type Motion,
} from './hardware'
import { Parts, Libraries, Inspector, api } from './Panels'
import './hardware.css'
import { Editor } from './Editor'
import { Account } from './Account'
import { Tour, firstVisit } from './Tour'
import './onboarding.css'
import SimulationWorker from './sim.worker?worker&inline'

type Project = { name: string; code: string; circuit: Circuit }
type Status = 'Ready' | 'Compiling' | 'Running' | 'Paused' | 'Error'
const demo: Project = { name: 'Blink circuit', code: blink, circuit: start }
// Retain the original storage keys so existing workspaces reopen after the Simtronix rename.
const storeKey = 'flux.project.v1'
const boardKey = (t: Target) => (t === 'uno' ? storeKey : storeKey + '.esp32')
function starter(target: Target): Project {
  if (target === 'uno') return demo
  const used = new Set(['IO23'])
  const devices = (['HC-SR04', 'SG90', 'DHT22'] as Model[]).map((m, i) => createDevice(m, target, used, i))
  const parts = start.parts.map((p) => (p.id === 'red' ? { ...p, a: 'IO23' } : p))
  return {
    name: 'Distance servo',
    code: sketch(target, devices, true),
    circuit: { target, devices, layout: { uno: [-5, -11], bread: [11, 33] }, parts },
  }
}
const kinds = { led: 'LED', wire: 'Jumper wire', resistor: 'Resistor' }
const palette = ['#ec2722', '#242226', '#217aff', '#16a061', '#efac15', '#994dd4']
const validBend = (bend: unknown) =>
  Array.isArray(bend) && bend.length === 2 && bend.every((v) => Number.isFinite(v) && Math.abs(v) <= 120)
function readProject(text: string): Project {
  const data = JSON.parse(text)
  const { layout, parts, target = 'uno', devices = [] } = data.circuit
  if (!['esp32', 'uno'].includes(target) || !Array.isArray(devices) || devices.length > 20) throw Error()
  const sockets = boardPins(target)
  if (
    typeof data.name !== 'string' ||
    !data.name.trim() ||
    typeof data.code !== 'string' ||
    data.code.length > 32000 ||
    ![layout.bread, layout.uno].every(
      (a) => Array.isArray(a) && a.length === 2 && a.every((n) => Number.isFinite(n) && Math.abs(n) < 10000),
    ) ||
    !Array.isArray(parts) ||
    parts.length > 100 ||
    new Set(parts.map((p) => p.id)).size !== parts.length
  )
    throw Error()
  const used = new Set()
  for (const p of parts) {
    if (
      (p.bend !== undefined && !validBend(p.bend)) ||
      !Object.hasOwn(kinds, p.kind) ||
      !/^([a-zA-Z0-9-]+)$/.test(p.id) ||
      ['uno', 'bread'].includes(p.id) ||
      (p.kind === 'resistor'
        ? !Number.isInteger(p.ohms) || p.ohms < 10 || p.ohms > 990000
        : !/^#[0-9a-f]{6}$/i.test(p.color))
    )
      throw Error()
    for (const pin of [p.a, p.b]) {
      if (
        typeof pin !== 'string' ||
        (!Object.hasOwn(holes, pin) && !(p.kind === 'wire' && Object.hasOwn(sockets, pin))) ||
        used.has(pin)
      )
        throw Error()
      used.add(pin)
    }
  }
  const ids = new Set(parts.map((p: Part) => p.id))
  for (const d of devices) {
    if (
      !models.includes(d.model) ||
      (d.pressed !== undefined && typeof d.pressed !== 'boolean') ||
      (d.axisY !== undefined && (!Number.isFinite(d.axisY) || d.axisY < 0 || d.axisY > 100)) ||
      ids.has(d.id) ||
      typeof d.id !== 'string' ||
      !/^[a-z0-9-]{1,64}$/i.test(d.id) ||
      ['uno', 'bread'].includes(d.id) ||
      ![d.x, d.z, d.value, d.humidity].every((n) => Number.isFinite(n) && Math.abs(n) < 10000) ||
      !Array.isArray(d.pins) ||
      (d.bends !== undefined &&
        (!Array.isArray(d.bends) ||
          d.bends.length !== d.pins.length ||
          d.bends.some((b: unknown) => b !== null && !validBend(b)))) ||
      signalNames(d.model).length !== d.pins.length
    )
      throw Error()
    ids.add(d.id)
    d.pins.forEach((n: number, i: number) => {
      const id = gpio(n, target)
      if (!allowed(d.model, target, i).includes(n) || used.has(id)) throw Error()
      used.add(id)
    })
  }
  return data
}
function load(t: Target = 'uno') {
  try {
    return readProject(localStorage.getItem(boardKey(t)) || '')
  } catch {
    return starter(t)
  }
}
function download(name: string, content: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function progress(value: number, msg: string) {
  const splash = document.querySelector('#splash')
  if (!splash) return
  splash.querySelector('progress')!.value = value
  splash.querySelector('span')!.textContent = msg
}
function Button({
  title,
  children,
  onClick,
  disabled = false,
  active = false,
  cls = '',
}: {
  title: string
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  active?: boolean
  cls?: string
}) {
  return (
    <button
      title={title}
      aria-label={title}
      disabled={disabled}
      className={cls + (active ? ' active' : '')}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
const format = (ms: number) => new Date(ms).toISOString().slice(14, 23)
function App() {
  const [project, setProject] = useState(() => {
      try {
        return load(localStorage.getItem('flux.active') === 'esp32' ? 'esp32' : 'uno')
      } catch {
        return demo
      }
    }),
    { code, circuit, name } = project
  const target = circuit.target || 'uno',
    devices = circuit.devices || []
  const [tour, setTour] = useState(firstVisit)
  const [libraries, showLibraries] = useState(false)
  const used = new Set([
    ...circuit.parts.flatMap((p) => [p.a, p.b]),
    ...devices.flatMap((d) => d.pins.map((n) => gpio(n, target))),
  ])
  const motion = useRef<Motion>({}),
    rpm = useRef<Motion>({})
  const [wiring, setWiring] = useState(''),
    [wireColor, setWireColor] = useState(palette[0])
  const [backend, setBackend] = useState(''),
    [zoom, setZoom] = useState(100),
    [tool, setTool] = useState<Tool>('select')
  const [popup, setPopup] = useState(''),
    [first, setFirst] = useState(''),
    [selected, setSelected] = useState('')
  const [status, setStatus] = useState<Status>('Ready'),
    [ms, setMs] = useState(0),
    [serial, setSerial] = useState(''),
    [message, setMessage] = useState('')
  const [warning, setWarning] = useState(''),
    [notice, setNotice] = useState(''),
    [saved, setSaved] = useState(true)
  const [expanded, expand] = useState(false),
    [showIDE, show] = useState(innerWidth > 720),
    [grid, setGrid] = useState(true)
  const [width, setWidth] = useState(34),
    [font, setFont] = useState(15)
  const bench = useRef<HTMLDivElement>(null),
    monitor = useRef<HTMLPreElement>(null),
    scene = useRef<Engine | null>(null)
  const standby = useRef<Worker | null>(null),
    worker = useRef<Worker | null>(null),
    request = useRef<AbortController | null>(null)
  const lastPins = useRef(''),
    history = useRef<Circuit[]>([]),
    future = useRef<Circuit[]>([])
  const current = useRef<Record<string, number>>({})
  const circuitRef = useRef(circuit)
  circuitRef.current = circuit
  const file = useRef<HTMLInputElement>(null),
    timer = useRef(0)
  const part = circuit.parts.find((p) => p.id === selected)
  const device = devices.find((d) => d.id === selected)
  const compat = target === 'esp32' || devices.length > 0
  const inRun = ['Running', 'Compiling', 'Paused'].includes(status)
  function toast(text: string) {
    clearTimeout(timer.current)
    setNotice(text)
    timer.current = window.setTimeout(() => setNotice(''), 3200)
  }
  function stop() {
    request.current?.abort()
    worker.current?.terminate()
    worker.current = null
    setStatus('Ready')
    setMs(0)
    setWarning('')
    current.current = {}
    scene.current?.light({})
    motion.current = {}
    rpm.current = {}
    scene.current?.animate({})
    lastPins.current = ''
  }
  function changeCode(value: string) {
    if (inRun || status === 'Error') {
      stop()
      setSerial('')
    }
    setProject((old) => ({ ...old, code: value }))
  }
  function commit(next: Circuit, record = true) {
    // Routing edits keep the simulated clock, serial output and actuator positions.
    const routingOnly =
      circuit.layout === next.layout &&
      circuit.parts.length === next.parts.length &&
      circuit.parts.every((p, i) => {
        const q = next.parts[i]
        return p === q || (p.kind === 'wire' && p.id === q.id && p.a === q.a && p.b === q.b)
      }) &&
      devices.length === (next.devices?.length ?? 0) &&
      devices.every((d, i) => {
        const n = next.devices![i]
        return (
          d === n ||
          (d.id === n.id &&
            d.pins === n.pins &&
            d.value === n.value &&
            d.humidity === n.humidity &&
            d.pressed === n.pressed &&
            d.axisY === n.axisY)
        )
      })
    if ((!routingOnly && inRun) || status === 'Error') {
      stop()
      setSerial('')
    }
    if (record) {
      history.current = [...history.current.slice(-79), circuit]
      future.current = []
    }
    setProject((p) => ({ ...p, circuit: next }))
  }
  function undo(back = true) {
    const previous = (back ? history : future).current.pop()
    if (!previous) return
    ;(back ? future : history).current.push(circuit)
    commit(previous, false)
    choose('select')
  }
  function choose(t: Tool) {
    scene.current?.cancel()
    setTool(t)
    setFirst('')
    setPopup('')
    setSelected('')
    setNotice('')
  }
  function viewLibraries() {
    show(true)
    showLibraries(true)
    setPopup('')
  }
  function addModule(m: Model) {
    try {
      let index = 0
      let d = createDevice(m, target, new Set(used), index)
      while (index < 28 && devices.some((o) => Math.abs(o.x - d.x) < 35 && Math.abs(o.z - d.z) < 28))
        d = createDevice(m, target, new Set(used), ++index)
      if (target === 'uno' && index === 1) d.x = 54
      commit({ ...circuit, devices: [...devices, d] })
      choose('select')
      setSelected(d.id)
      requestAnimationFrame(() => scene.current?.fit())
    } catch (e) {
      setPopup('')
      toast((e as Error).message)
    }
  }
  function updateDevice(d: Device, live: boolean) {
    const next = devices.map((o) => (o.id === d.id ? d : o))
    if (!live) {
      commit({ ...circuit, devices: next })
      return
    }
    worker.current?.postMessage({ type: 'devices', devices: next })
    setProject({ ...project, circuit: { ...circuit, devices: next } })
  }
  function remove(id: string) {
    if (devices.some((d) => d.id === id)) {
      commit({ ...circuit, devices: devices.filter((d) => d.id !== id) })
      setSelected('')
      requestAnimationFrame(() => scene.current?.fit())
      return
    }
    if (!circuit.parts.some((p) => p.id === id)) {
      toast('Select a wire, resistor or LED to remove it.')
      return
    }
    commit({ ...circuit, parts: circuit.parts.filter((p) => p.id !== id) })
    setSelected('')
  }
  function edit(changes: Partial<Part>) {
    commit({ ...circuit, parts: circuit.parts.map((p) => (p === part ? { ...p, ...changes } : p)) })
  }
  function click(id: string, pin: string) {
    setPopup('')
    setNotice('')
    if (tool === 'select') {
      setSelected(id)
      return
    }
    if (tool === 'pan') return
    if (tool === 'delete') {
      remove(id)
      return
    }
    if (circuit.parts.length >= 100) {
      toast('This project has reached the 100-part limit.')
      return
    }
    if (!pin || (!holes[pin] && tool !== 'wire')) {
      toast(tool === 'wire' ? 'Choose a header pin or breadboard hole.' : 'Select a hole on the breadboard.')
      return
    }
    if (used.has(pin)) {
      toast('That socket is occupied. Choose another hole.')
      return
    }
    if (!first) {
      setFirst(pin)
      return
    }
    if (first === pin) {
      setFirst('')
      return
    }
    const next = {
      id: crypto.randomUUID(),
      kind: tool,
      a: first,
      b: pin,
      color: tool === 'led' ? '#ff2414' : palette[0],
      ohms: 330,
    }
    commit({ ...circuit, parts: [...circuit.parts, next] })
    choose('select')
    setSelected(next.id)
  }
  const events = useRef({ click, commit })
  events.current = { click, commit }
  useEffect(() => {
    let disposed = false
    const startBench = async () => {
      progress(12, 'Loading editor and firmware…')
      const warm = new SimulationWorker()
      standby.current = warm
      const preloaded = new Promise<void>((resolve, reject) => {
        warm.onmessage = () => {
          warm.onmessage = null
          resolve()
        }
        warm.onerror = () => reject(new Error('Simulation worker could not load.'))
        warm.postMessage({ type: 'preload', hex: firmware })
      })
      const [{ createScene }] = await Promise.all([import('./scene'), document.fonts.ready, preloaded])
      const element = bench.current!
      const actions = {
        wiring: (message: string) => {
          setWiring(message)
          if (message) {
            setNotice('')
            setPopup('')
            setSelected('')
          }
        },
        feedback: toast,
        click: (id: string, pin: string) => events.current.click(id, pin),
        move: (c: Circuit) => events.current.commit(c),
        zoom: setZoom,
        progress,
      }
      try {
        return await createScene(element, circuit, actions)
      } catch (e) {
        if (!navigator.gpu) throw e
        element.replaceChildren()
        return createScene(element, circuit, actions, true)
      }
    }
    startBench()
      .then((engine) => {
        if (disposed) return engine.destroy()
        scene.current = engine
        setBackend(engine.backend)
        progress(100, 'Ready')
        requestAnimationFrame(() => document.getElementById('splash')?.remove())
      })
      .catch((e) => {
        console.error(e)
        progress(
          0,
          e.message?.includes('worker')
            ? e.message
            : 'Could not start graphics. Enable WebGPU or WebGL 2 and reload.',
        )
      })
    return () => {
      disposed = true
      scene.current?.destroy()
      standby.current?.terminate()
      worker.current?.terminate()
      request.current?.abort()
    }
  }, [])
  useEffect(() => {
    scene.current?.update(circuit)
  }, [circuit])
  useEffect(() => {
    scene.current?.tool(tool, selected, wireColor)
  }, [tool, selected, wireColor])
  useEffect(() => {
    try {
      localStorage.setItem(boardKey(target), JSON.stringify(project))
      localStorage.setItem('flux.active', target)
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [project])
  useEffect(() => {
    if (monitor.current) monitor.current.scrollTop = monitor.current.scrollHeight
  }, [serial])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        choose('select')
        return
      }
      if ((e.target as HTMLElement).closest('input,textarea,[contenteditable],select')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo(!e.shiftKey)
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (part || device) remove(selected)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  async function run(verifyOnly = false) {
    if (status === 'Running' || status === 'Paused') {
      worker.current?.postMessage({ type: status === 'Running' ? 'pause' : 'resume' })
      setStatus(status === 'Running' ? 'Paused' : 'Running')
      return
    }
    stop()
    setPopup('')
    setSerial('')
    setStatus('Compiling')
    showLibraries(false)
    const controller = new AbortController()
    request.current = controller
    try {
      let hex = firmware
      if (compat || verifyOnly || code.trim() !== blink.trim()) {
        const mode = compat && !verifyOnly ? 'simulate' : 'verify'
        if (verifyOnly) {
          const needed = required(target, [], code)
          if (needed.length) {
            const installed = JSON.parse(await api('libraries', '', controller.signal))
            const missing = needed.filter((name) => !installed[name])
            if (missing.length) {
              viewLibraries()
              throw Error('Install for board verification: ' + missing.join(', '))
            }
          }
        }
        hex = await api('compile?board=' + target + '&mode=' + mode, code, controller.signal)
        if (mode === 'verify' && !(hex.startsWith(':') || hex.trim() === 'verified'))
          throw Error('Local compiler unavailable.')
      }
      if (controller.signal.aborted) return
      if (verifyOnly) {
        setStatus('Ready')
        setSerial('Build successful · ' + boards[target])
        return
      }
      const w = standby.current ?? new SimulationWorker()
      standby.current = null
      worker.current = w
      w.onmessage = ({ data }) => {
        if (w !== worker.current) return
        if (data.error) {
          stop()
          setStatus('Error')
          setSerial(data.error)
          show(true)
          return
        }
        if (data.motion) {
          motion.current = data.motion
          rpm.current = data.rpm
          scene.current?.animate(data.motion)
        }
        setMs(data.ms)
        if (data.serial) setSerial((s) => (s + data.serial).slice(-16000))
        const key = JSON.stringify(data.pins)
        if (key !== lastPins.current) {
          const result = evaluate(circuitRef.current.parts, data.pins)
          scene.current?.light(result.currents)
          current.current = result.currents
          setWarning(result.warning)
          lastPins.current = key
        }
      }
      w.onerror = () => {
        stop()
        setStatus('Error')
        setSerial('Firmware stopped unexpectedly.')
      }
      w.postMessage(compat ? { type: 'model', binary: hex, target, devices } : { type: 'start', hex })
      setStatus('Running')
    } catch (e) {
      if (controller.signal.aborted) return
      setStatus('Error')
      setSerial((e as Error).message)
      show(true)
    }
  }
  function open(next: Project) {
    stop()
    choose('select')
    history.current = []
    future.current = []
    setProject(next)
    showLibraries(false)
    setSerial('')
    requestAnimationFrame(() => scene.current?.fit())
  }
  const toggle = (key: string) => {
    setPopup((p) => (p === key ? '' : key))
    setSelected('')
  }
  function send() {
    if (!message.trim()) return
    if (!worker.current) {
      toast('Run the simulation to send serial data.')
      return
    }
    worker.current.postMessage({ type: 'serial', text: message })
    setSerial((s) => s + '› ' + message + '\n')
    setMessage('')
  }
  const hint =
    tool === 'delete'
      ? 'Click a part to delete it'
      : tool === 'pan'
        ? 'Drag to pan'
        : tool === 'select'
          ? ''
          : first
            ? label(first) + ' → ' + (tool === 'led' ? 'Select cathode (−)' : 'Select the other end')
            : tool === 'led'
              ? 'Select anode (+) on breadboard'
              : tool === 'resistor'
                ? 'Choose two breadboard holes'
                : 'Drag or tap two sockets'
  return (
    <div className="app" style={{ '--ide': width + '%', '--mono': font + 'px' } as React.CSSProperties}>
      <header>
        <picture className="brand" title="Simtronix">
          <source media="(max-width: 510px)" srcSet="/sim-cube.svg" />
          <img src="/simtronix.svg" alt="Simtronix" />
        </picture>
        <i />
        <div className="anchor">
          <Button title="Project menu" cls="project" onClick={() => toggle('project')}>
            <span>{name}</span>
            <ChevronDown size={17} />
          </Button>
          {popup === 'project' && (
            <div className="menu projectmenu">
              <label>
                Project name
                <input
                  value={name}
                  maxLength={45}
                  onChange={(e) => setProject({ ...project, name: e.target.value })}
                  onBlur={() => {
                    if (!name.trim()) setProject({ ...project, name: 'Untitled circuit' })
                  }}
                />
              </label>
              <button
                onClick={() => {
                  download(name + '.json', JSON.stringify(project, null, 2))
                  setPopup('')
                }}
              >
                <Download /> Export project
              </button>
              <button onClick={() => file.current?.click()}>
                <FolderOpen /> Open project
              </button>
              <button onClick={() => toggle('new')}>
                <Plus /> Clear breadboard
              </button>
              <button onClick={() => toggle('reset')}>
                <RotateCcw /> Restore {target === 'uno' ? 'Blink' : 'ESP32'} example
              </button>
            </div>
          )}
        </div>
        <input
          ref={file}
          hidden
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              open(readProject(await f.text()))
            } catch {
              toast('Invalid Simtronix project. Your circuit was kept.')
            }
          }}
        />
        <span className="save" title={saved ? 'Saved on this device' : 'Local storage unavailable'}>
          {saved ? <CheckCheck /> : <Info />}
        </span>
        <div className="anchor boardChoice">
          <Button cls="boardBtn" title="Select board" onClick={() => toggle('boards')}>
            <Cpu size={17} />
            <span>{target === 'esp32' ? 'ESP32' : 'Arduino Uno'}</span>
            <ChevronDown size={15} />
          </Button>
          {popup === 'boards' && (
            <div className="menu boardMenu">
              <b>Board workspace</b>
              {(['uno', 'esp32'] as Target[]).map((t) => (
                <button
                  key={t}
                  className={t === target ? 'active' : ''}
                  onClick={() => (t === target ? setPopup('') : open(load(t)))}
                >
                  <Cpu />
                  {boards[t]}
                </button>
              ))}
              <small>Each board keeps its own circuit and sketch.</small>
            </div>
          )}
        </div>
        <div className="spacer" />
        <div className="history">
          <Button title="Undo circuit change" disabled={!history.current.length} onClick={() => undo()}>
            <Undo2 />
          </Button>
          <Button title="Redo circuit change" disabled={!future.current.length} onClick={() => undo(false)}>
            <Redo2 />
          </Button>
          <i />
        </div>
        <Button
          title={
            status === 'Running'
              ? 'Pause simulation'
              : status === 'Paused'
                ? 'Resume simulation'
                : 'Run simulation'
          }
          cls="run"
          disabled={status === 'Compiling' || !backend}
          onClick={() => run()}
        >
          {status === 'Running' ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          <span>
            {status === 'Running'
              ? 'Pause'
              : status === 'Paused'
                ? 'Resume'
                : status === 'Compiling'
                  ? 'Compiling…'
                  : 'Run simulation'}
          </span>
        </Button>
        {inRun && (
          <Button title="Stop simulation" onClick={stop}>
            <Square fill="currentColor" size={17} />
          </Button>
        )}
        <Button title="Toggle IDE" cls={showIDE ? 'mobileOnly' : ''} onClick={() => show(!showIDE)}>
          <PanelRight />
        </Button>
        <Button title="Settings" onClick={() => toggle('settings')}>
          <Settings />
        </Button>
        <Account onOpen={() => choose('select')} running={inRun} saved={saved} />
      </header>
      <main>
        <section className="workspace">
          <div className={'canvas ' + (grid ? 'grid' : '')} ref={bench} />
          <div className="bar tools">
            <Button
              title="Add parts"
              cls="add"
              active={popup === 'parts' || ['resistor', 'led'].includes(tool)}
              onClick={() => toggle('parts')}
            >
              <Plus />
              <span>Add parts</span>
            </Button>
            <i />
            <Button
              title="Select · drag background to orbit"
              active={tool === 'select'}
              onClick={() => choose('select')}
            >
              <MousePointer2 />
            </Button>
            <Button title="Pan" active={tool === 'pan'} onClick={() => choose('pan')}>
              <Hand />
            </Button>
            <Button
              title="Connect wire"
              cls="wireTool"
              active={tool === 'wire'}
              onClick={() => choose(tool === 'wire' ? 'select' : 'wire')}
            >
              <Spline />
            </Button>
            <Button
              title="Delete tool"
              active={tool === 'delete'}
              onClick={() =>
                part || device ? remove(selected) : choose(tool === 'delete' ? 'select' : 'delete')
              }
            >
              <Trash2 />
            </Button>
            {popup === 'parts' && <Parts choose={choose} add={addModule} close={() => setPopup('')} />}
          </div>
          {(hint || notice || warning || wiring) && (
            <div className={'hint ' + (warning ? 'warn' : '')}>
              <span>{notice || wiring || warning || hint}</span>
              {tool === 'wire' && !wiring && !notice && !warning && (
                <div className="wireColors">
                  {palette.map((shade, i) => (
                    <button
                      key={shade}
                      title={['Red', 'Black', 'Blue', 'Green', 'Yellow', 'Purple'][i] + ' wire'}
                      style={{ backgroundColor: shade }}
                      aria-pressed={shade === wireColor}
                      onClick={() => setWireColor(shade)}
                    />
                  ))}
                </div>
              )}
              <button
                aria-label="Dismiss"
                onClick={() => {
                  setWarning('')
                  choose('select')
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {device && (
            <Inspector
              device={device}
              change={updateDevice}
              used={used}
              target={target}
              remove={() => remove(selected)}
              libraries={viewLibraries}
              example={() => setPopup('generate')}
              close={() => setSelected('')}
              motion={motion.current}
              rpm={rpm.current}
            />
          )}
          {selected && !device && (
            <div className="inspector menu">
              <div className="row">
                <b>{part ? kinds[part.kind] : selected === 'uno' ? boards[target] : 'Mini breadboard'}</b>
                <button aria-label="Close inspector" onClick={() => setSelected('')}>
                  <X />
                </button>
              </div>
              {part ? (
                <>
                  <small>
                    {label(part.a)} → {label(part.b)}{' '}
                    {part.kind !== 'wire' ? ' · ' + (current.current[part.id] || 0).toFixed(2) + ' mA' : ''}
                  </small>
                  {part.kind === 'wire' && (
                    <>
                      <div className="wireEnds">
                        {(['a', 'b'] as const).map((end, i) => (
                          <label key={end}>
                            {i ? 'To' : 'From'}
                            <select
                              aria-label={i ? 'Wire end' : 'Wire start'}
                              value={part[end]}
                              onChange={(e) => edit({ [end]: e.target.value })}
                            >
                              {Object.entries({ Controller: boardPins(target), Breadboard: holes }).map(
                                ([group, pins]) => (
                                  <optgroup key={group} label={group}>
                                    {Object.keys(pins)
                                      .filter((pin) => pin === part[end] || !used.has(pin))
                                      .map((pin) => (
                                        <option key={pin}>{pin}</option>
                                      ))}
                                  </optgroup>
                                ),
                              )}
                            </select>
                          </label>
                        ))}
                      </div>
                      <small>Drag either plug to reconnect. Drag the middle to bend.</small>
                      {part.bend && (
                        <button onClick={() => edit({ bend: undefined })}>
                          <RotateCcw />
                          Reset bend
                        </button>
                      )}
                    </>
                  )}
                  {part.kind === 'resistor' ? (
                    <label>
                      Resistance
                      <select value={part.ohms} onChange={(e) => edit({ ohms: Number(e.target.value) })}>
                        {[...new Set([100, 220, 330, 470, 1000, 2200, 4700, 10000, part.ohms])].map((n) => (
                          <option key={n} value={n}>
                            {n} Ω
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <div className="swatches">
                      {(part.kind === 'led' ? ['#ff2414', '#16a061', '#217aff'] : palette).map((color) => (
                        <button
                          aria-label={'Use ' + color}
                          key={color}
                          style={{ backgroundColor: color }}
                          onClick={() => edit({ color })}
                        >
                          {part.color === color && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  )}
                  {part.kind === 'led' && (
                    <button onClick={() => edit({ a: part.b, b: part.a })}>
                      <ArrowLeftRight />
                      Reverse polarity
                    </button>
                  )}
                  <button onClick={() => remove(part.id)}>
                    <Trash2 />
                    Remove
                  </button>
                </>
              ) : (
                <small>
                  {selected === 'uno'
                    ? target === 'uno'
                      ? 'ATmega328P · 16 MHz · 5 V'
                      : 'ESP32-WROOM-32 · 3.3 V GPIO'
                    : '170 sockets · A–E and F–J share separate strips in each column.'}
                </small>
              )}
            </div>
          )}
          <div className="bar zoom">
            <Button title="Zoom out" onClick={() => scene.current?.zoom(0.8)}>
              <Minus />
            </Button>
            <Button title="Reset view" onClick={() => scene.current?.fit()}>
              {zoom}%
            </Button>
            <Button title="Zoom in" onClick={() => scene.current?.zoom(1.25)}>
              <Plus />
            </Button>
            <i />
            <Button title="Fit circuit" onClick={() => scene.current?.fit()}>
              <Maximize />
            </Button>
          </div>
          <Button
            title="Toggle top view"
            cls="orientation"
            onClick={() => {
              const next = bench.current!.dataset.top !== 'yes'
              bench.current!.dataset.top = next ? 'yes' : 'no'
              scene.current?.fit(next)
            }}
          >
            <Box size={27} />
          </Button>
        </section>
        {(showIDE || tour) && (
          <aside>
            <div
              className="split"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  setWidth(Math.max(26, Math.min(65, 100 - (100 * e.clientX) / innerWidth)))
              }}
            />
            {libraries && (
              <Libraries target={target} devices={devices} code={code} close={() => showLibraries(false)} />
            )}
            <div className="heading sketchHead">
              <CodeXml className="panelIcon" />
              sketch.ino
              <div className="spacer" />
              <Button title="Libraries" cls="libraryLink" onClick={viewLibraries}>
                <Library />
                <span>Libraries</span>
              </Button>
              <Button title="Verify sketch" onClick={() => run(true)} disabled={inRun}>
                <FileCode2 />
              </Button>
              <Button title="Download sketch" onClick={() => download('sketch.ino', code)}>
                <Download />
              </Button>
              <Button title="Editor options" onClick={() => toggle('editor')}>
                <MoreVertical />
              </Button>
              {popup === 'editor' && (
                <div className="menu options">
                  <button
                    onClick={() => {
                      show(false)
                      setPopup('')
                    }}
                  >
                    <PanelRight />
                    Hide IDE
                  </button>
                  <button onClick={() => toggle('settings')}>
                    <Settings />
                    Editor settings
                  </button>
                </div>
              )}
            </div>
            {compat && (
              <div className="modelBar">
                <span title="Run uses WebAssembly models. Verify uses the selected Arduino toolchain.">
                  {target === 'uno' ? 'Uno' : 'ESP32'} · API simulation
                </span>
                <button title="Generate project sketch" onClick={() => setPopup('generate')}>
                  <FilePlus2 size={15} />
                  Generate sketch
                </button>
              </div>
            )}
            <Editor key={target} code={code} change={changeCode} />
            <div className={'serial ' + (expanded ? 'expanded' : '')}>
              <div className="heading">
                <Terminal />
                Serial Monitor
                <div className="spacer" />
                <Button title="Clear monitor" onClick={() => setSerial('')}>
                  <Trash2 />
                </Button>
                <Button title="Resize serial monitor" onClick={() => expand(!expanded)}>
                  {expanded ? <Minimize2 /> : <Maximize2 />}
                </Button>
              </div>
              <pre className={status === 'Error' ? 'error' : ''} ref={monitor}>
                {serial ||
                  (status === 'Ready'
                    ? 'Ready to simulate.'
                    : status === 'Compiling'
                      ? 'Compiling for ' + boards[target] + '…'
                      : 'Listening…')}
              </pre>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  send()
                }}
              >
                <input
                  value={message}
                  placeholder="Type a message to send…"
                  aria-label="Serial message"
                  onChange={(e) => setMessage(e.target.value)}
                />
                <button title="Send message">
                  <CornerDownLeft />
                </button>
              </form>
            </div>
          </aside>
        )}
      </main>
      <footer>
        <em className={status} />
        {status}
        <i />
        <Clock3 size={16} />
        {format(ms)}
        <div className="spacer" />
        {backend}
      </footer>
      {tour && backend && (
        <Tour
          canRunBlink={!inRun && project === demo && saved}
          close={(start) => {
            setTour(false)
            if (start) void run()
          }}
        />
      )}
      {popup === 'generate' && (
        <div className="shade" onClick={() => setPopup('')}>
          <section role="dialog" className="preview" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <b>Generate project sketch</b>
              <button title="Close preview" onClick={() => setPopup('')}>
                <X />
              </button>
            </div>
            <p>
              {boards[target]} · {devices.length} modules. Replace the current sketch with an example for the
              assigned pins. Undo in the editor to recover the previous code.
            </p>
            <pre>
              {sketch(
                target,
                devices,
                circuit.parts.some((p) => p.a === 'IO23' || p.b === 'IO23'),
              )}
            </pre>
            <div className="row">
              <button onClick={viewLibraries}>
                <Library size={16} />
                Libraries
              </button>
              <button
                className="run"
                onClick={() => {
                  changeCode(
                    sketch(
                      target,
                      devices,
                      circuit.parts.some((p) => p.a === 'IO23' || p.b === 'IO23'),
                    ),
                  )
                  setPopup('')
                  showLibraries(false)
                  show(true)
                  setSelected('')
                }}
              >
                Use sketch
              </button>
            </div>
          </section>
        </div>
      )}
      {['settings', 'reset', 'new'].includes(popup) && (
        <div className="shade" onClick={() => setPopup('')}>
          <section role="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <b>
                {popup === 'settings'
                  ? 'Workspace settings'
                  : popup === 'reset'
                    ? 'Restore ' + (target === 'uno' ? 'Blink' : 'ESP32') + ' example?'
                    : 'Clear breadboard?'}
              </b>
              <button aria-label="Close" onClick={() => setPopup('')}>
                <X />
              </button>
            </div>
            {popup === 'settings' ? (
              <>
                <label>
                  Show dot grid
                  <input type="checkbox" checked={grid} onChange={() => setGrid(!grid)} />
                </label>
                <label>
                  Editor font size
                  <select value={font} onChange={(e) => setFont(Number(e.target.value))}>
                    {[12, 13, 14, 15, 16, 17, 18, 20].map((n) => (
                      <option key={n} value={n}>
                        {n} px
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Drag between sockets to wire. Move a plug to reconnect or pull the middle of a jumper to
                  bend it. Drag empty space to orbit, hold Shift to pan, and scroll to zoom. Drag board edges
                  to move them. Press Escape to cancel a tool.
                </p>
                <button
                  className="replayTour"
                  onClick={() => {
                    choose('select')
                    showLibraries(false)
                    setTour(true)
                  }}
                >
                  <Compass size={18} /> Replay guided tour
                </button>
                <small>
                  {backend} · {boards[target]} · Local autosave
                </small>
              </>
            ) : (
              <>
                <p>
                  {popup === 'reset'
                    ? 'This will replace the current sketch and circuit.'
                    : 'Remove all wires and components. Your sketch will be kept.'}
                </p>
                <button
                  className="run"
                  onClick={() =>
                    open(
                      popup === 'reset'
                        ? starter(target)
                        : { ...project, circuit: { ...circuit, parts: [], devices: [] } },
                    )
                  }
                >
                  Continue
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
