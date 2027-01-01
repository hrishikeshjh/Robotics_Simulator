import {desktop, browserCompiler, buildModel} from './desktop'
import {pruneAssembly} from './assembly'
import type {Bookmark} from './tutorials'
import {controllerType,controllers,previewOnly} from './controllers'
import { LessonPicker, LessonCard, useLesson } from './Lessons'
import { reconnectCoil, restoreRepair } from './lessons'
import { encodeWorkspace, protectAutosave, readWorkspace, type Workspace } from './workspace'
import { boardKey } from './snapshots'
import {matrixLab} from './matrixLab'
import {driverLab} from './driverLab'
import {Diagnostics} from './Diagnostics'
import {Vault,useRevision,type Remote} from './Vault'
import { recordMotion,type MotionPoint } from './plot'
import { Plot } from './Plot'
import {lightLab} from './lightLab'
import type {BusFrame} from './bus'
import {CoursePanel} from './CoursePanel'
import {roverLab,type Pose} from './rover'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  SlidersHorizontal,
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
  History,
  GraduationCap,
  Compass,
  Activity,
  FlaskConical,
  Info,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import './style.css'
import blink from './blink.ino?raw'
import firmware from './blink.hex?raw'
import { Probe } from './Probe'
import { measure, type Sample } from './meter'
import { tidyWires } from './routing'
import { motorLab } from './motorLab'
import { pulseLab } from './pulseLab'
import { SignalHistory } from './signals'
import { d9 } from './d9'
import { start, holes, boardPins, label, type Circuit, type Part } from './circuit'
import {
  breadStrip,
  blockSize,
  createBlock,
  family,
  removeBlock,
  socketMap,
  terminalName,
  type Block,
} from './blocks'
import { blockInputs } from './blockSignals'
import type { Engine, Tool } from './scene'
import {
  boards,
  createDevice,
  sketch,
  gpio,
  required,
  type Target,
  type Device,
  type Model,
  type Motion,
} from './hardware'
import { Parts, Libraries, Inspector, BlockInspector, api } from './Panels'
import './hardware.css'
import { Editor } from './Editor'
import { Account } from './Account'
import { Tour, firstVisit } from './Tour'
import { FirstCircuit } from './FirstCircuit'
import { showLoader, finishLoading, progress, loadingFailed } from './loader'
import { readWelcome } from './welcome'
import { guestProfile, readSession } from './session'
import './onboarding.css'
import SimulationWorker from './sim.worker?worker&inline'

import { clearBreadboard, kinds, readProject, encodeProject, type Project } from './project'
type Status = 'Ready' | 'Compiling' | 'Running' | 'Paused' | 'Error'
const demo: Project = { name: 'Blink circuit', code: blink, circuit: start }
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
const pythonDemo=`from machine import Pin
from simtronix import sleep_ms

led = Pin(23, Pin.OUT)
while True:
    led.on()
    print("IO23:1")
    await sleep_ms(500)
    led.off()
    print("IO23:0")
    await sleep_ms(500)
`
const palette = ['#ec2722', '#242226', '#217aff', '#16a061', '#efac15', '#994dd4']
function load(t: Target): Workspace {
  try {
    return readWorkspace(localStorage.getItem(boardKey(t)) || '')
  } catch {
    return { project: starter(t) }
  }
}
function download(name: string, content: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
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
function initialWorkspace(): Workspace {
  try {
    return load(localStorage.getItem('flux.active') === 'esp32' ? 'esp32' : 'uno')
  } catch {
    return { project: demo }
  }
}
const TutorialReader = React.lazy(() => import('./TutorialReader'))
function App({ initial }: { initial: Workspace }) {
  const [project, setProject] = useState(initial.project),
    { code, circuit, name } = project
  const target = circuit.target || 'uno',
    devices = circuit.devices || []
  const py=project.language==='python'
  const [world,setWorld]=useState(!!circuit.course)
  const [plot,showPlot]=useState(false)
  const [editorSession,setEditorSession]=useState(0)
  const [jump,setJump]=useState<{line:number;column?:number;length?:number}>()
  const [steps,setSteps]=useState<Record<string,number>>({})
  const [bus,setBus]=useState<BusFrame>()
  const [busView,showBus]=useState(false)
  const [motionHistory,setMotionHistory]=useState<MotionPoint[]>([])
  const [rover,setRover]=useState<Pose>()
  const [intro, setIntro] = useState(readWelcome)
  const [tour, setTour] = useState(()=>!intro && !/^#(project|copy)=/.test(location.hash)&&firstVisit())
  const [libraries, showLibraries] = useState(false)
  const used = new Set([
    ...circuit.parts.flatMap((p) => [p.a, p.b]),
    ...devices.flatMap((d) => d.pins.map((n) => gpio(n, target))),
  ])
  const motion = useRef<Motion>({}),
    rpm = useRef<Motion>({})
  const [ledColor, setLedColor] = useState('#ff2414')
  const [wiring, setWiring] = useState(''),
    [wireColor, setWireColor] = useState(palette[0])
  const [backend, setBackend] = useState(''),
    [zoom, setZoom] = useState(100),
    [tool, setTool] = useState<Tool>('select')
  const [incoming,setIncoming]=useState(()=>!desktop && /^#(project|copy)=/.test(location.hash)?location.hash:'')
  const [imported, setImported] = useState<Project>()
  const [remote,connectRemote]=useState<Remote>()
  const revision=useRevision(remote)
  const newer=!!remote && revision!=null && revision>remote.revision
  const [popup, setPopup] = useState(incoming?'vault':''),
    [first, setFirst] = useState(''),
    [selected, setSelected] = useState('')
  const [status, setStatus] = useState<Status>('Ready'),
    [ms, setMs] = useState(0),
    [serial, setSerial] = useState(''),
    [message, setMessage] = useState('')
  const errorLine=status==='Error'?serial.match(/(?:sketch\.cpp|[\w.-]+\.ino):(\d+):/):null
  const [signals] = useState(() => new SignalHistory())
  const [probePin, setProbePin] = useState('')
  const [sample, setSample] = useState<Sample | null>(null)
  const [dismissed, dismiss] = useState<string[]>([])
  const packState = circuit.course?.pack ? rover : undefined
  const [guide,setGuide]=useState<Bookmark|undefined>(initial.guide)
  const {lesson,setLesson}=useLesson({project,rover,bus,steps,ms,running:status==='Running'||status==='Paused'}, initial.lesson)
  const meter = useMemo(() => measure(circuit, sample, packState), [circuit, sample, packState])
  const issue = sample && meter.faults.find((fault) => !dismissed.includes(fault.message))
  const warning = issue?.message ?? ''
  const [notice, setNotice] = useState(''),
    [saveError, setSaveError] = useState('')
  const saved = !saveError
  const checkedBoard = useRef<Target | null>(null)
  const [recovery, setRecovery] = useState<string | null>(null)
  const [expanded, expand] = useState(false),
    [showIDE, show] = useState(!!initial.guide || !!initial.lesson || innerWidth > 720),
    [grid, setGrid] = useState(true)
  const [width, setWidth] = useState(34),
    [font, setFont] = useState(15)
  const bench = useRef<HTMLDivElement>(null),
    monitor = useRef<HTMLPreElement>(null),
    scene = useRef<Engine | null>(null)
  // Live controls can change while the compiler is running, before a worker
  // exists to receive their update messages.
  const latestCircuit = useRef(circuit)
  useLayoutEffect(() => { latestCircuit.current = circuit }, [circuit])
  const standby = useRef<Worker | null>(null),
    worker = useRef<Worker | null>(null),
    request = useRef<AbortController | null>(null)
  const lastPins = useRef(''),
    history = useRef<Circuit[]>([]),
    future = useRef<Circuit[]>([])
  const file = useRef<HTMLInputElement>(null),
    timer = useRef(0)
  const part = circuit.parts.find((p) => p.id === selected)
  const device = devices.find((d) => d.id === selected)
  const block = circuit.blocks?.find((b) => b.id === selected)
  const simLibrary=/^\s*#include\s*[<"]Simtronix\.h[>"]/m.test(code)
  const activeBoard=circuit.controller?controllerType(circuit.blocks?.find(b=>b.id===circuit.controller)):undefined
  const compat = target === 'esp32' || devices.length > 0 || !!circuit.blocks?.length || (browserCompiler && code.trim() !== blink.trim())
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
    signals.clear()
    setStatus('Ready')
    setMs(0)
    dismiss([])
    setSample(null)
    setMotionHistory([])
    setRover(undefined)
    setBus(undefined)
    setSteps({})
    showBus(false)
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
    setProject((old) => py?{...old,python:value}:({ ...old, code: value }))
  }
  function commit(next: Circuit, record = true, liveLabEdit = false) {
    next=pruneAssembly(next)
    // Routing edits keep the simulated clock, serial output and actuator positions.
    const routingOnly =
      circuit.controller===next.controller &&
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
      }) &&
      (circuit.blocks?.length ?? 0) === (next.blocks?.length ?? 0) &&
      (circuit.blocks ?? []).every((b, i) => {
        const n = next.blocks![i]
        return (
          b === n ||
          (b.id === n.id &&
            b.name === n.name &&
            b.path === n.path &&
            b.state === n.state &&
            b.note === n.note &&
            b.pins.length === n.pins.length &&
            b.pins.every((p, j) => p === n.pins[j]) &&
            b.drive.length === n.drive.length &&
            b.drive.every((v, j) => v === n.drive[j]))
        )
      })
    // Only the guided passive load changes live. No peripheral model or sketch changes.
    if ((!routingOnly && inRun && !(liveLabEdit && !compat && worker.current)) || status === 'Error') {
      stop()
      setSerial('')
    }
    if (!routingOnly) dismiss([])
    if (record) {
      history.current = [...history.current.slice(-79), circuit]
      future.current = []
    }
    // Restoring a controller via history can follow a switch to MicroPython.
    // Retain both programs but select the only language supported by the module.
    setProject((p) => next.controller && p.language==='python'
      ? {...p, circuit:next, language:'cpp'}
      : {...p, circuit:next})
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
  function probe(pin: string) {
    choose('probe')
    setProbePin(pin)
  }
  function viewLibraries() {
    show(true)
    showLibraries(true)
    setPopup('')
  }
  function addModule(m: Model) {
    try {
      if (devices.length >= 20) throw Error('This project has reached the 20-module limit.')
      let index = 0
      let d = createDevice(m, target, new Set(used), index)
      while (
        devices.some((o) => Math.abs(o.x - d.x) < 35 && Math.abs(o.z - d.z) < 28) ||
        circuit.blocks?.some((b) => {
          const [w, h] = blockSize(b)
          return Math.abs(b.x - d.x) < w / 2 + 22 && Math.abs(b.z - d.z) < h / 2 + 18
        })
      ) {
        d = createDevice(m, target, new Set(used), ++index)
        if (target === 'uno' && index === 1) d.x = 54
      }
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
  function place(item: { name: string; path?: string }) {
    try {
      const b = createBlock(circuit, item)
      commit({ ...circuit, blocks: [...(circuit.blocks ?? []), b] })
      choose('select')
      setSelected(b.id)
      requestAnimationFrame(() => scene.current?.fit())
    } catch (e) {
      setPopup('')
      toast((e as Error).message)
    }
  }
  function updateBlock(b: Block, live = false) {
    const next: Circuit = {
      ...circuit,
      blocks: (circuit.blocks ?? []).map((o) => (o.id === b.id ? b : o)),
    }
    if (!live) {
      commit(next)
      return
    }
    worker.current?.postMessage({ type: 'circuit', circuit: next })
    setProject((p) => ({ ...p, circuit: next }))
  }
  function remove(id: string) {
    if (circuit.blocks?.some((b) => b.id === id)) {
      commit(removeBlock(circuit, id))
      setSelected('')
      requestAnimationFrame(() => scene.current?.fit())
      return
    }
    if (devices.some((d) => d.id === id)) {
      const course = circuit.course
      commit({
        ...circuit,
        ...(course?.sonarServo === id ? {course: {...course, sonarServo: undefined}} : {}),
        devices: devices.filter((d) => d.id !== id),
      })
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
    if (tool === 'probe') {
      if (pin) setProbePin(pin)
      else toast('Choose a pin, jumper or breadboard hole.')
      return
    }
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
    if (!pin || (!holes[pin] && !breadStrip(pin, circuit.blocks).length && tool !== 'wire')) {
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
      color: tool === 'led' ? ledColor : palette[0],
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
      .then(async (engine) => {
        await finishLoading()
        if (disposed) return engine.destroy()
        scene.current = engine
        setBackend(engine.backend)
      })
      .catch((e) => {
        console.error(e)
        loadingFailed(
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
    if (!intro) scene.current?.update(circuit)
  }, [circuit, intro])
  useEffect(() => {
    if (!intro) scene.current?.tool(tool, tool === 'probe' ? probePin : selected, wireColor)
  }, [tool, selected, wireColor, probePin, backend, intro])
  useEffect(() => {
    if (!intro) scene.current?.light(sample ? meter.currents : {}, meter.read, meter.net)
  }, [meter, sample, backend, intro])
  useEffect(() => {
    try {
      if (checkedBoard.current !== target) {
        const backup = protectAutosave(localStorage, boardKey(target))
        setRecovery(backup)
        checkedBoard.current = target
      }
      localStorage.setItem(boardKey(target), encodeWorkspace(project, lesson, guide))
      localStorage.setItem('flux.active', target)
      setSaveError('')
    } catch (error) {
      if (checkedBoard.current !== target) {
        checkedBoard.current = null
        setRecovery(null)
      }
      setSaveError(error instanceof Error && !(error instanceof DOMException)
        ? error.message
        : 'Local storage is full or unavailable. Export your project to keep a copy.')
    }
  }, [project, lesson, guide])
  useEffect(() => {
    if (monitor.current) monitor.current.scrollTop = monitor.current.scrollHeight
  }, [serial,bus,busView])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('#splash, dialog[open], [role="dialog"]')) return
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
        if (part || device || block) remove(selected)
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
      const port=py?await (await import('./python')).pythonPort(controller.signal):undefined
      if (browserCompiler && !py && (compat || verifyOnly)) {
        hex = await buildModel(activeBoard ?? target, code, controller.signal, (pct) => {
          if (controller.signal.aborted) return
          if (pct < 100) setSerial(`Loading browser C++ compiler… ${pct}% (cached on your device after first use)`)
          else setSerial('Compiling sketch in your browser…')
        })
      } else if (!py&&(compat || verifyOnly || code.trim() !== blink.trim())) {
        const mode = compat && !verifyOnly ? 'simulate' : 'verify'
        if (verifyOnly) {
          const needed = required(target, [], code)
          if (needed.length) {
            const installed = JSON.parse(await api('libraries', '', controller.signal))
            const missing = needed.filter((name) => !installed[name])
            if (missing.length) {
              viewLibraries()
              throw Error((document.documentElement.dataset.hosted ? 'Missing on the verification server: ' : 'Install for board verification: ') + missing.join(', '))
            }
          }
        }
        hex = await api('compile?board=' + (activeBoard??target) + '&mode=' + mode, code, controller.signal)
        if (mode === 'verify' && !(hex.startsWith(':') || hex.trim() === 'verified'))
          throw Error('Local compiler unavailable.')
      }
      if (controller.signal.aborted) return
      if (verifyOnly) {
        setStatus('Ready')
        setSerial((browserCompiler ? 'Simulation build successful · ' : 'Build successful · ') + (activeBoard?controllers[activeBoard].name:boards[target]))
        return
      }
      const w = standby.current ?? new SimulationWorker()
      standby.current = null
      worker.current = w
      w.onmessage = ({ data }) => {
        if (w !== worker.current) return
        if(data.finished){setStatus('Ready');w.terminate();worker.current=null;controller.abort();return}
        if (data.error) {
          stop()
          setStatus('Error')
          setSerial(data.error)
          show(true)
          return
        }
        if(data.breakpoint){setStatus('Paused');setJump({line:data.breakpoint})}
        if(data.steps)setSteps(data.steps)
        if(data.bus)setBus(data.bus)
        if(data.rover){
          setRover(data.rover)
          setMotionHistory(history=>recordMotion(history,data.rover))
        }
        if (data.motion) {
          motion.current = data.motion
          rpm.current = data.rpm
          scene.current?.animate(data.motion)
        }
        signals.append(data.signals, data.ms * 1000)
        setMs(data.ms)
        if (data.serial) setSerial((s) => (s + data.serial).slice(-16000))
        const key = JSON.stringify([data.pins, data.modes])
        if (key !== lastPins.current) {
          setSample({ pins: data.pins, modes: data.modes })
          lastPins.current = key
        }
      }
      w.onerror = () => {
        stop()
        setStatus('Error')
        setSerial('Firmware stopped unexpectedly.')
      }
      const current = latestCircuit.current
      if(port)w.postMessage({type:'python',port,code:project.python,circuit:current},[port])
      else w.postMessage(
        compat ? { type: 'model', binary: hex, target, devices: current.devices ?? [], circuit: current } : { type: 'start', hex },
      )
      setStatus('Running')
    } catch (e) {
      if (controller.signal.aborted) return
      setStatus('Error')
      setSerial((e as Error).message)
      show(true)
    }
  }
  function open(next: Project) {
    setGuide(undefined)
    setLesson(undefined)
    setEditorSession(session=>session+1)
    setJump(undefined)
    connectRemote(undefined)
    stop()
    choose('select')
    setProbePin('')
    history.current = []
    future.current = []
    setProject(next)
    setWorld(!!next.circuit.course)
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
        : tool === 'select' || tool === 'probe'
          ? ''
          : first
            ? label(first) + ' → ' + (tool === 'led' ? 'Select cathode (−)' : 'Select the other end')
            : tool === 'led'
              ? 'Select anode (+) on breadboard'
              : tool === 'resistor'
                ? 'Choose two breadboard holes'
                : 'Drag or tap two sockets'
  return (
    <div className={intro ? "app learning" : "app"} style={{ '--ide': width + '%', '--mono': font + 'px' } as React.CSSProperties}>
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
              {saveError && <p className="storageIssue" role="alert">{saveError}</p>}
              {recovery !== null && <p className="storageIssue">We kept a copy of an unreadable autosave.</p>}
              <button onClick={() => file.current?.click()}>
                <FolderOpen /> Open project
              </button>
              <button
                onClick={() => {
                  download(name + '.json', encodeProject(project, 2))
                  setPopup('')
                }}
              >
                <Download /> Export project
              </button>
              {recovery !== null && (
                <button onClick={() => download(target + '-recovery.json', recovery)}>
                  <Download /> Download recovery file
                </button>
              )}
              <button className="historyLink" onClick={()=>toggle('vault')}><History/> Projects &amp; history</button>
              <h3>Workbench</h3>
              <button onClick={()=>{show(true);toggle('diagnostics')}}><Activity/> Check circuit</button>
              <button
                onClick={() => {
                  const next = tidyWires(circuit)
                  setPopup('')
                  if (next !== circuit) commit(next)
                  toast(
                    next === circuit
                      ? 'No unbent jumpers need rerouting.'
                      : 'Jumpers tidied. Existing bends were kept.',
                  )
                }}
              >
                <Spline /> Tidy wires
              </button>
              <h3>Learn &amp; experiment</h3>
              <button onClick={()=>{show(true);toggle('tutorials')}}><BookOpen/> Project tutorials</button>
              <button onClick={()=>toggle('lessons')}><GraduationCap/> Guided lessons</button>
              {target === 'uno' && (
                <button onClick={() => toggle('lab')}>
                  <FlaskConical /> D9 LED lab
                </button>
              )}
              <button onClick={() => toggle('pulses')}>
                <Activity /> PWM &amp; servo lab
              </button>
              <button onClick={() => toggle('motors')}>
                <ArrowLeftRight /> Dual motor lab
              </button>
              <button onClick={() => toggle('stepper')}><RotateCcw/> Stepper lab</button>
              <button onClick={() => toggle('matrix')}><Box/> SPI matrix</button>
              <button onClick={() => toggle('light')}><SlidersHorizontal/> I²C light meter</button>
              <button onClick={() => toggle('rover')}><Box/> Rover course</button>
              <h3>Reset workspace</h3>
              <button onClick={() => toggle('new')}>
                <Trash2 /> Clear breadboard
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
            clearTimeout(timer.current)
            setNotice('')
            try {
              setImported(readProject(await f.text()))
              setPopup('vault')
            } catch {
              setPopup('')
              toast('Invalid Simtronix project. Your circuit was kept.')
            }
          }}
        />
        {saved && (
          <span className="save" title="Saved on this device">
            <CheckCheck /> <span>Saved locally</span>
          </span>
        )}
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
                  onClick={() => {
                    if (t === target) return setPopup('')
                    const workspace = load(t)
                    open(workspace.project)
                    if (workspace.guide) {setGuide(workspace.guide);show(true)}
                    if (workspace.lesson) {
                      setLesson(workspace.lesson)
                      show(true)
                    }
                  }}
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
        {status==='Paused'&&<Button title="Step 20 ms" onClick={()=>worker.current?.postMessage({type:'step'})}><ArrowLeftRight/></Button>}
        {inRun && (
          <Button title="Stop simulation"  onClick={stop}>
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
          {!intro&&circuit.course&&world&&scene.current?<CoursePanel engine={scene.current} circuit={circuit} state={rover}
            exit={()=>setWorld(false)} reset={stop} change={next=>{
              worker.current?.postMessage({type:'circuit',circuit:next})
              setProject(p=>({...p,circuit:next}))
            }}/> : <>
          {circuit.course&&<button className="returnCourse" onClick={()=>{choose('select');setWorld(true)}}><Box/>Rover</button>}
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
              title="Trace and probe"
              active={tool === 'probe'}
              onClick={() =>
                tool === 'probe'
                  ? choose('select')
                  : probe(
                      part?.a ||
                        probePin ||
                        circuit.parts.find(
                          (p) => p.kind === 'wire' && !p.a.startsWith('GND') && boardPins(target)[p.a],
                        )?.a ||
                        (target === 'uno' ? 'D9' : 'IO18'),
                    )
              }
            >
              <Activity />
              <span className="probeLabel">Probe</span>
            </Button>
            <Button
              title="Delete tool"
              active={tool === 'delete'}
              onClick={() =>
                part || device || block ? remove(selected) : choose(tool === 'delete' ? 'select' : 'delete')
              }
            >
              <Trash2 />
            </Button>
            {popup === 'parts' && (
              <Parts
                saved={circuit.blocks}
                inspect={(id) => {
                  choose('select')
                  setSelected(id)
                }}
                place={place}
                choose={(kind, color) => {
                  setLedColor(color ?? '#ff2414')
                  choose(kind)
                }}
                add={addModule}
                close={() => setPopup('')}
              />
            )}
          </div>
          {tool === 'probe' && (
            <Probe
              key={project.lab}
              history={signals}
              paused={status === 'Paused'}
              togglePause={() => run()}
              pulseLab={project.lab === 'pulses'}
              circuit={circuit}
              meter={meter}
              pin={probePin}
              select={setProbePin}
              close={() => choose('select')}
              ms={ms}
              running={inRun}
              lab={target === 'uno' && project.lab === 'd9'}
              change={(next) => commit(next, true, true)}
            />
          )}
          {(hint || notice || warning || wiring) && (
            <div className={'hint ' + (warning ? 'warn' : '')}>
              <span>{notice || wiring || warning || hint}</span>
              {issue && !notice && !wiring && (
                <button className="locate" onClick={() => probe(issue.pin)}>
                  Locate
                </button>
              )}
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
                  if (warning && !notice && !wiring) dismiss([...dismissed, warning])
                  if (tool === 'probe') setNotice('')
                  else choose('select')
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
              example={() => py?toast('Switch to sketch.ino to generate Arduino code.'):setPopup('generate')}
              close={() => setSelected('')}
              motion={motion.current}
              rpm={rpm.current}
            />
          )}
          {block && (
            <BlockInspector canActivate={!py&&!circuit.course} steps={steps[block.id]??0} bus={bus}
              key={block.id}
              block={block}
              wiring={{ circuit, meter, rewire: commit, probe }}
              example={() => py?toast('Switch to sketch.ino to generate Arduino code.'):setPopup('generate')}
              target={target}
              change={updateBlock}
              remove={() => remove(block.id)}
              close={() => setSelected('')}
            />
          )}
          {selected && !device && !block && (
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
                    {terminalName(label(part.a), circuit.blocks)} →{' '}
                    {terminalName(label(part.b), circuit.blocks)}{' '}
                    {sample &&
                      part.kind !== 'wire' &&
                      (meter.unsafe.has(part.id)
                        ? ' · Unsafe'
                        : ' · ' + meter.currents[part.id].toFixed(2) + ' mA')}
                  </small>
                  <button onClick={() => probe(part.a)}>
                    <Activity /> Trace and probe
                  </button>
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
                              {Object.entries({
                                Controller: boardPins(target),
                                Breadboard: holes,
                                Modules: socketMap(circuit.blocks),
                              }).map(([group, pins]) => (
                                <optgroup key={group} label={group}>
                                  {Object.keys(pins)
                                    .filter((pin) => pin === part[end] || !used.has(pin))
                                    .map((pin) => (
                                      <option key={pin} value={pin}>
                                        {terminalName(pin, circuit.blocks)}
                                      </option>
                                    ))}
                                </optgroup>
                              ))}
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
                        {[...new Set([100, 220, 330, 470, 1000, 2200, 4700, 10000, 20000, 47000, 100000, part.ohms])].map((n) => (
                          <option key={n} value={n}>
                            {n} Ω
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <div className="swatches">
                      {(part.kind === 'led' ? ['#ff2414', '#16a061', '#217aff', '#efac15'] : palette).map(
                        (color) => (
                          <button
                            aria-label={'Use ' + color}
                            key={color}
                            style={{ backgroundColor: color }}
                            onClick={() => edit({ color })}
                          >
                            {part.color === color && <Check size={14} />}
                          </button>
                        ),
                      )}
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
          </>}
        </section>
        {!intro && (showIDE || tour) && (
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
              {target==='esp32'&&!activeBoard?<select className="language" aria-label="Sketch language" value={py?'python':'cpp'} onChange={e=>{
                stop();setSerial('');setProject({...project,language:e.target.value==='python'?'python':'cpp',python:project.python??pythonDemo})
              }}><option value="cpp">sketch.ino</option><option value="python">main.py</option></select>:'sketch.ino'}
              <div className="spacer" />
              <Button title="Libraries" cls="libraryLink" onClick={viewLibraries}>
                <Library />
                <span>Libraries</span>
              </Button>
              <Button title={browserCompiler ? "Check simulation code" : "Verify sketch"} onClick={() => run(true)} disabled={inRun||py||simLibrary||!!activeBoard&&previewOnly(activeBoard)}>
                <FileCode2 />
              </Button>
              <Button title="Download sketch" onClick={() => download(py?'main.py':'sketch.ino',py?project.python!:code)}>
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
            {(guide || popup==='tutorials') && <React.Suspense fallback={<p role="status">Loading tutorials…</p>}>
              <TutorialReader project={project} mark={guide} library={popup==='tutorials'}
                close={()=>setPopup('')} show={()=>setPopup('tutorials')} update={setGuide}
                start={(next,mark)=>{
                  open(next)
                  setPopup('')
                  setGuide(mark)
                  show(true)
                  showPlot(false)
                  expand(false)
                }}
              />
            </React.Suspense>}
            {lesson && <LessonCard
              key={lesson.id}
              progress={lesson}
              close={()=>setLesson(undefined)}
              pick={()=>toggle('lessons')}
              diagnose={()=>toggle('diagnostics')}
              running={inRun}
              undo={()=>{
                const restored = restoreRepair(project, lesson.editedCode)
                if (!restored) return toast(lesson.editedCode
                  ? 'Check the irL constant and the original sensor pins before restoring.'
                  : 'Check the sensor lead and free its original pin before restoring.')
                stop()
                if (lesson.editedCode) changeCode(restored.code)
                else commit(restored.circuit)
              }}
              findGain={()=>{
                const lines=code.split('\n')
                const i=lines.findIndex(line=>/^\s*const float kp = 65\s*,/.test(line))
                if(i<0||py)return toast('Find kp in the Arduino sketch and change its value to 60.')
                stop()
                setJump({line:i+1,column:lines[i].indexOf('65'),length:2})
              }}
              reconnect={()=>{
                const next=reconnectCoil(project)
                if(next===circuit)toast('Check both A1 terminals. A jumper may already occupy one.')
                else commit(next)
              }}
            />}
            {py&&<div className="modelBar">ESP32 · MicroPython · await sleep_ms() to yield</div>}
            {compat && !py && (
              <div className="modelBar">
                <span title={browserCompiler ? (desktop ? "Local WebAssembly simulation" : "Browser WebAssembly simulation (runs on your device)") : "Run uses WebAssembly models. Verify uses the selected Arduino toolchain."}>
                  {activeBoard?controllers[activeBoard].name:target === 'uno' ? 'Uno' : 'ESP32'} · API simulation{simLibrary||!!activeBoard&&previewOnly(activeBoard)?' · No native build':''}
                </span>
                {!activeBoard&&<button title="Generate project sketch" onClick={() => setPopup('generate')}>
                  <FilePlus2 size={15} />
                  Generate sketch
                </button>}
              </div>
            )}
            <Editor py={py} target={target} jump={jump} key={target+py+editorSession} code={py?project.python!:code} change={changeCode} />
            <div className={'serial ' + (expanded ? 'expanded' : '')}>
              <div className="heading">
                <Terminal />
                {busView?'I²C log':plot&&status!=='Error'?'Plotter':'Serial Monitor'}
                <Button title="Serial plotter" active={plot} onClick={()=>{showPlot(!plot);showBus(false)}}><Activity/></Button>
                {!!bus?.log.length&&<Button title="Toggle I²C log" active={busView} onClick={()=>{showBus(!busView);showPlot(false)}}>I²C</Button>}
                <div className="spacer" />
                <Button title="Clear monitor" onClick={() => setSerial('')}>
                  <Trash2 />
                </Button>
                <Button title="Resize serial monitor" onClick={() => expand(!expanded)}>
                  {expanded ? <Minimize2 /> : <Maximize2 />}
                </Button>
              </div>
              {errorLine&&<button className="jumpError" onClick={()=>setJump({line:Number(errorLine[1])})}>Go to line {errorLine[1]}</button>}
              {plot&&status!=='Error'?<Plot serial={serial} history={circuit.course?motionHistory:undefined}/>:<pre className={status === 'Error' ? 'error' : ''} ref={monitor}>
                {busView&&bus ? bus.log.join('\n') : serial ||
                  (status === 'Ready'
                    ? 'Ready to simulate.'
                    : status === 'Compiling'
                      ? 'Compiling for ' + boards[target] + '…'
                      : 'Listening…')}
              </pre>}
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
        {remote && <button className="revisionStatus" onClick={()=>toggle('vault')}>
          {newer ? 'Review v'+revision : revision===null ? 'Check server' : 'Server v'+remote.revision}
        </button>}
        <div className="spacer" />
        {saveError || recovery !== null ? (
          <button className="saveWarning" onClick={() => setPopup('project')}
            title={saveError || 'An unreadable autosave was preserved. Download it from the project menu.'}>
            <Info size={15} /> {saveError ? 'Not saved' : 'Recovery file'}
          </button>
        ) : backend}
      </footer>
      {intro && backend && scene.current && (
        <FirstCircuit
          engine={scene.current}
          welcome={intro}
          close={() => {
            void showLoader('Opening your workbench…')
            setIntro(null)
            scene.current?.update(circuit)
            scene.current?.fit()
            void finishLoading()
          }}
        />
      )}
      {tour && backend && (
        <Tour
          canRunBlink={!inRun && saved && encodeProject(project) === encodeProject(demo)}
          close={(start) => {
            setTour(false)
            if (start) void run()
          }}
        />
      )}
      {popup==='lessons'&&<LessonPicker
        project={project}
        close={()=>setPopup('')}
        start={(next,id)=>{
          open(next)
          setLesson({id,results:[]})
          show(true)
          showPlot(false)
          expand(false)
          if(id==='coil'||id==='light')setSelected('U2')
        }}
      />}
      {popup === 'diagnostics' && (
        <Diagnostics
          log={serial}
          signals={signals}
          ms={ms}
          code={py ? '' : code}
          meter={meter}
          circuit={circuit}
          close={()=>setPopup('')}
          inspectLine={line=>{setPopup('');show(true);setJump({line})}}
          editCode={(next,line)=>{
            setPopup('')
            show(true)
            changeCode(next)
            setJump({line})
          }}
          locate={pin=>{setWorld(false);probe(pin)}}
          apply={next=>{commit(next);choose('select');setWorld(false);scene.current?.fit()}}
        />
      )}
      {popup==='vault'&&<Vault imported={imported} newer={newer} project={project} open={open} remote={remote} connect={connectRemote} incoming={incoming} close={()=>{
        setImported(undefined)
        if(incoming){window.history.replaceState(null,'',location.pathname+location.search);setIncoming('')}
        setPopup('')
      }}/>}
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
              {boards[target]} · {devices.length + (circuit.blocks?.length ?? 0)} modules. Replace the current
              sketch with an example for the assigned pins. Undo in the editor to recover the previous code.
            </p>
            <pre>
              {sketch(
                target,
                devices,
                circuit.parts.some((p) => p.a === 'IO23' || p.b === 'IO23'),
                blockInputs(circuit),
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
                      blockInputs(circuit),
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
      {['settings', 'reset', 'new', 'lab', 'pulses', 'motors', 'rover','light','stepper','matrix'].includes(popup) && (
        <div className="shade" onClick={() => setPopup('')}>
          <section role="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <b>
                {popup === 'settings'
                  ? 'Workspace settings'
                  : popup === 'matrix' ? 'SPI matrix' : popup === 'stepper' ? 'Stepper lab' : popup === 'light' ? 'I²C light meter' : popup === 'rover' ? 'Rover course' : popup === 'pulses'
                    ? 'PWM & servo lab'
                    : popup === 'motors'
                      ? 'Dual motor lab'
                      : popup === 'lab'
                        ? 'D9 LED lab'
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
                <button className="replayTour" disabled={inRun} onClick={async () => {
                  void showLoader('Preparing your first LED…')
                  const session = await readSession(AbortSignal.timeout(5000)).catch(() => null)
                  await finishLoading()
                  const kit = (session?.user ? session.user.profile : guestProfile())?.mascot ?? 'Spark'
                  choose('select')
                  showLibraries(false)
                  setIntro({ key:'replay', kit, step:0 })
                }}>
                  <Play size={17} /> Build your first circuit
                </button>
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
                  {backend} · {boards[target]} · {saved ? 'Local autosave' : 'Not saved'}
                </small>
              </>
            ) : popup === 'matrix' ? (
              <>
                <p>Send a scrolling diagonal to a MAX7219. In Logic select {target==='uno'?'D11 and D13':'IO23 and IO18'} for data and clock, then choose SPI.</p>
                <p>This replaces your circuit and sketch. Export first to keep a copy.</p>
                <button className="run" onClick={()=>{open(matrixLab(target));setSelected('U1')}}>Open SPI matrix</button>
              </>
            ) : popup === 'stepper' ? (
              <>
                <p>Drive a 200-step bipolar motor from an A4988. Inspect the commanded shaft angle, change direction or disconnect a winding.</p>
                <p>This replaces your circuit and sketch. Export first to keep a copy.</p>
                <button className="run" onClick={()=>{open(driverLab(target));setSelected('U2')}}>Open stepper lab</button>
              </>
            ) : popup === 'light' ? (
            <>
              <p>Read a BH1750 over Wire and update a 16×2 LCD. Select U1 to adjust light. Open the I²C log in the serial monitor to inspect bus traffic.</p>
              <p>This replaces your circuit and sketch. Export first to keep a copy.</p>
              <button className="run" onClick={()=>{open(lightLab(target));setSelected('U2')}}>Open light meter</button>
            </>
            ) : popup === 'rover' ? (
              <>
                <p>Run a two-wheel rover on a 3D track. Change the wall position, edit the line or open Circuit to inspect the wiring. Use Follow for a closer view.</p>
                <p>This replaces your current circuit and sketch. Export your project first to keep a copy.</p>
                <button className="run" onClick={()=>open(roverLab(target))}>Open rover course</button>
              </>
            ) : popup === 'pulses' || popup === 'motors' ? (
              <>
                <p>
                  {popup === 'motors'
                    ? 'Run the sketch to drive two gear motors at different duty cycles. Motor B reverses every two seconds. Open the U2 rocker switch to cut motor power while the controller keeps running.'
                    : 'Compare LED brightness control with a servo signal. Run the example, pause the logic analyzer and change the duty cycle or pulse width in the sketch.'}
                </p>
                <p>
                  This replaces the current {target === 'uno' ? 'Uno' : 'ESP32'} circuit and sketch. Export
                  your project first to keep a copy.
                </p>
                <div className="labChoices">
                  <button
                    className="run"
                    onClick={() => {
                      if (popup === 'motors') {
                        const lab = motorLab(target)
                        open(lab)
                        setSelected(lab.circuit.blocks?.find((b) => family(b) === 'switch')?.id ?? '')
                      } else {
                        open(pulseLab(target))
                        probe(target === 'uno' ? 'D5' : 'IO18')
                      }
                    }}
                  >
                    {popup === 'motors' ? 'Open motor lab' : 'Open pulse lab'}
                  </button>
                </div>
              </>
            ) : popup === 'lab' ? (
              <>
                <p>
                  Build a blinking LED in four steps or open the wired example. Run the sketch, then
                  disconnect ground and compare the probe with the serial monitor.
                </p>
                <p>
                  This replaces the current Uno circuit and sketch. Export your project first to keep a copy.
                </p>
                <div className="labChoices">
                  <button
                    onClick={() => {
                      open(d9)
                      probe('D9')
                    }}
                  >
                    Open wired example
                  </button>
                  <button
                    className="run"
                    onClick={() => {
                      open({ ...d9, circuit: { ...d9.circuit, parts: [] } })
                      probe('D9')
                    }}
                  >
                    Build step by step
                  </button>
                </div>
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
                        : clearBreadboard(project),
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
createRoot(document.getElementById('root')!).render(<App initial={initialWorkspace()} />)
