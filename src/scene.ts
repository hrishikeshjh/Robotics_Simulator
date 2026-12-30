import {makeWorld,type WorldView} from './world'
import { breadStrip, blockSize, copper, socketMap, terminal, terminalName } from './blocks'
import * as T from 'three/webgpu'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import {
  blockModel,
  breadboard,
  contact,
  partModel,
  uno,
  devkit,
  moduleModel,
  signalCable,
  signalColors,
  wireCurve,
} from './models'
import {
  connectivity,
  endpoint,
  holes,
  boardPins,
  label,
  type Circuit,
  type Part,
  type Kind,
} from './circuit'

export type Tool = 'select' | 'pan' | 'delete' | 'probe' | Kind
type Actions = {
  wiring: (s: string) => void
  feedback: (s: string) => void
  click: (id: string, pin: string) => void
  move: (c: Circuit) => void
  zoom: (value: number) => void
  progress: (pct: number, msg: string) => void
}
import { allowed, gpio, signalNames, type Motion, type Device } from './hardware'
import { attached, connect, connectionError, strip, type Connection } from './wires'
export type Engine = {
  world: (view?: WorldView) => void
  pick: (x:number,y:number) => [number,number]|undefined
  zoom: (by: number) => void
  fit: (top?: boolean) => void
  lessonView: (focus: 'uno' | 'bread' | 'all') => void
  lessonPoint: (pin: string) => {x: number; y: number}
  update: (c: Circuit) => void
  light: (
    currents: Record<string, number>,
    read?: (id: string) => unknown,
    network?: (id: string) => string,
  ) => void
  animate: (values: Motion) => void
  backend: string
  tool: (t: Tool, selected: string, color: string) => void
  cancel: () => void
  destroy: () => void
}
export async function createScene(
  el: HTMLDivElement,
  initial: Circuit,
  actions: Actions,
  webgl = false,
): Promise<Engine> {
  const { progress } = actions
  progress(23, 'Initializing graphics…')
  const renderer = new T.WebGPURenderer({ alpha: true, antialias: true, forceWebGL: webgl || !navigator.gpu })
  await renderer.init()
  const gpu = 'isWebGPUBackend' in renderer.backend
  const device = gpu ? (renderer.backend as unknown as { device: GPUDevice }).device : null
  device?.pushErrorScope('validation')
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', '3D electronics workbench')
  el.appendChild(canvas)
  const tooltip = document.createElement('div')
  tooltip.className = 'pin'
  el.appendChild(tooltip)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-60, 60, 60, -60, 0.1, 1200)
  renderer.setPixelRatio(Math.min(2, Math.max(devicePixelRatio, gpu ? 1.5 : 1)))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const sun = new T.DirectionalLight(0xfff6ed, 1.72)
  sun.position.set(47, 105, -40)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { top: 96, bottom: -96, left: -96, right: 96, near: 1, far: 260 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.055
  sun.shadow.bias = -0.0001
  sun.shadow.radius = 5
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xe1d9cc, 0.38))
  progress(39, 'Preparing studio lighting…')
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.025, 0.1, 100, { size: 128 })
  scene.environment = environment.texture
  scene.environmentIntensity = 0.29
  room.dispose()
  pmrem.dispose()
  const floor = new T.Mesh(
    new T.PlaneGeometry(1600, 1600),
    new T.ShadowMaterial({ color: 0x3e3026, opacity: 0.036, transparent: true, depthWrite: false }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  floor.renderOrder = -3
  scene.add(floor)
  progress(57, 'Building the electronics bench…')
  const controllers = { uno: uno(), esp32: devkit() }
  const boards = { uno: controllers.uno, bread: breadboard() }
  controllers.esp32.add(contact(55, 28))
  const blocks = new Map<string, T.Group>()
  let extra = socketMap(initial.blocks)
  const modules = new Map<string, T.Group>()
  const cables = new Map<string, T.Group[]>()
  let terminalIds: string[] = []
  let net = connectivity(initial.parts)
  boards.uno.add(contact(68, 53))
  boards.bread.add(contact(46, 35))
  const parts = new Map<string, T.Group>()
  let circuit = initial,
    tool: Tool = 'select',
    scale = 1,
    tilt = 0.635,
    yaw = -0.36
  const target = new T.Vector3(-2, 4, 1)
  const ray = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  let ready = false,
    frame = 0
  let arena:ReturnType<typeof makeWorld>|undefined, worldView:WorldView|undefined
  function draw() {
    if (!ready || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (worldView) {
        arena??=makeWorld(environment.texture)
        arena.render(renderer,worldView,el.clientWidth,el.clientHeight)
      } else renderer.render(scene, camera)
    })
  }
  function view() {
    const w = el.clientWidth || 1,
      h = el.clientHeight || 1
    const unit = Math.min(w / 101, h / (w < 500 ? 123 : 110)) * scale
    camera.left = -w / (2 * unit)
    camera.right = -camera.left
    camera.top = h / (2 * unit)
    camera.bottom = -camera.top
    camera.position
      .copy(target)
      .add(
        new T.Vector3(
          Math.sin(yaw) * Math.sin(tilt),
          Math.cos(tilt),
          Math.cos(yaw) * Math.sin(tilt),
        ).multiplyScalar(360),
      )
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    dirty = true
    paint(pointer)
    el.style.backgroundSize = 20 * scale + 'px ' + 20 * scale + 'px'
    draw()
  }
  function resize() {
    renderer.setSize(el.clientWidth, el.clientHeight)
    view()
  }
  function disposeObject(o: T.Object3D, all = false) {
    o.traverse((obj) => {
      if (obj instanceof T.Mesh || obj instanceof T.Sprite) {
        if (obj instanceof T.Mesh) obj.geometry.dispose()
        if (all || obj instanceof T.Sprite || obj.material.userData.dynamic) {
          obj.material.map?.dispose()
          obj.material.dispose()
        }
      }
      if (obj instanceof T.PointLight) obj.dispose()
    })
    o.removeFromParent()
  }
  function update(c: Circuit) {
    const t = c.target || 'uno'
    const prevSockets = extra
    if (c.blocks !== circuit.blocks) extra = socketMap(c.blocks)
    terminalIds = Object.keys({ ...boardPins(t), ...holes, ...extra })
    for (const [id, obj] of blocks) {
      const b = c.blocks?.find((b) => b.id === id)
      if (b && obj.userData.block.pins === b.pins && obj.userData.block.note === b.note) continue
      disposeObject(obj)
      blocks.delete(id)
    }
    for (const b of c.blocks ?? []) {
      const obj = blocks.get(b.id) ?? blockModel(b)
      if (!blocks.has(b.id)) {
        obj.userData.key = b.id
        blocks.set(b.id, obj)
        scene.add(obj)
      }
      obj.userData.block = b
      obj.position.set(b.x, 0, b.z)
    }
    if (boards.uno !== controllers[t]) {
      boards.uno.removeFromParent()
      boards.uno = controllers[t]
    }
    const devices = c.devices || []
    for (const [id, o] of modules) {
      if (devices.some((d) => d.id === id && d.model === o.userData.device.model)) continue
      disposeObject(o)
      modules.delete(id)
      cables.get(id)?.forEach((item) => disposeObject(item))
      cables.delete(id)
    }
    for (const d of devices) {
      const obj = modules.get(d.id) ?? moduleModel(d)
      const prev = obj.userData.device
      obj.userData.key = d.id
      obj.userData.device = d
      const control = obj.userData.control
      if (control) {
        if (d.model === 'Potentiometer') control.rotation.y = ((50 - d.value) * Math.PI) / 60
        if (d.model === 'Reed switch') control.position.z = d.pressed ? 3.7 : 8.5
        if (d.model === 'Emergency stop NC') control.position.y = d.pressed ? -2.7 : 0
        if (d.model === 'Toggle switch SPST') control.rotation.z = d.pressed ? -0.47 : 0.47
        if (d.model === 'Rocker switch SPST') control.rotation.x = d.pressed ? -0.19 : 0.19
        if (d.model === 'Pushbutton') control.position.y = d.pressed ? -1.7 : 0
        if (d.model === 'Limit switch') control.rotation.z = d.pressed ? 0.012 : 0.21
        if (d.model === 'Joystick') {
          control.rotation.z = (50 - d.value) * 0.007
          control.rotation.x = ((d.axisY ?? 50) - 50) * 0.007
          control.position.y = d.pressed ? 8 : 10
        }
      }
      if (!prev) {
        modules.set(d.id, obj)
        scene.add(obj)
      }
      if (
        !prev ||
        prev.x !== d.x ||
        prev.z !== d.z ||
        prev.pins !== d.pins ||
        prev.bends !== d.bends ||
        circuit.layout !== c.layout ||
        c.target !== circuit.target
      ) {
        obj.position.set(d.x, 0, d.z)
        cables.get(d.id)?.forEach((item) => disposeObject(item))
        const leads = d.pins.map((_, i) => {
          const line = signalCable(d, i, c.layout, t, obj.userData.ends[i])
          line.userData.key = d.id
          scene.add(line)
          return line
        })
        cables.set(d.id, leads)
      }
    }
    for (const board of ['uno', 'bread'] as const) {
      const [x, z] = c.layout[board],
        o = boards[board]
      o.position.set(x, 0, z)
      o.userData.key = board
      scene.add(o)
    }
    for (const [id, o] of parts)
      if (
        c.target !== circuit.target ||
        c.layout !== circuit.layout ||
        (prevSockets !== extra &&
          [o.userData.part.a, o.userData.part.b].some((pin: string) =>
            prevSockets[pin]?.some((v, i) => v !== extra[pin]?.[i]),
          )) ||
        !c.parts.includes(o.userData.part)
      ) {
        disposeObject(o)
        parts.delete(id)
      }
    for (const p of c.parts)
      if (!parts.has(p.id)) {
        const obj = partModel(p, c.layout, t, undefined, extra)
        obj.userData.key = p.id
        obj.userData.part = p
        parts.set(p.id, obj)
        scene.add(obj)
      }
    if (c.parts !== circuit.parts || c.blocks !== circuit.blocks || c === initial)
      net = connectivity(copper(c))
    circuit = c
    dirty = true
    paint(pointer)
    draw()
  }
  function animate(values: Motion) {
    for (const [id, o] of modules) {
      const rgb = o.userData.rgb
      if (rgb) {
        const packed = values[id] || 0
        if (packed !== o.userData.displayed) {
          o.userData.displayed = packed
          rgb.color.setHex(packed || 0xcacac5)
          rgb.emissive.setHex(packed)
          rgb.emissiveIntensity = 0.7
          draw()
        }
      }
      const pivot = o.userData.pivot
      if (!pivot) continue
      const angle = values[id] ?? (o.userData.device.model === 'SG90' ? 90 : 0)
      const next = (angle * Math.PI) / 180
      if (pivot.rotation.y !== next) {
        pivot.rotation.y = next
        draw()
      }
    }
  }
  function light(
    currents: Record<string, number>,
    read?: (id: string) => unknown,
    network?: (id: string) => string,
  ) {
    if (network) {
      net = network
      if (tool === 'probe' || selected) {
        shadeCables()
        paint(pointer)
      }
    }
    for (const obj of blocks.values()) {
      const lamps = obj.userData.lamps as T.MeshStandardMaterial[] | undefined
      if (!lamps) continue
      const b = obj.userData.block
      const ground = read?.(terminal(b, 3))
      lamps.forEach((lamp, i) => {
        const v = read?.(terminal(b, i))
        const light = typeof v === 'number' && typeof ground === 'number' && v - ground >= 2 ? 1.4 : 0
        if (lamp.emissiveIntensity !== light) {
          lamp.emissiveIntensity = light
          draw()
        }
      })
    }
    for (const [id, o] of parts)
      if (o.userData.lens) {
        const brightness = Math.min(1, (currents[id] || 0) / 9)
        if (o.userData.brightness === brightness) continue
        o.userData.brightness = brightness
        o.userData.lens.emissiveIntensity = brightness * 1.8
        o.userData.light.intensity = brightness * 200
        o.userData.glow.material.opacity = Math.sqrt(brightness)
        draw()
      }
  }
  function zoom(by: number) {
    scale = Math.max(0.18, Math.min(4, scale * by))
    actions.zoom(Math.round(scale * 100))
    view()
  }
  function fit(top = false) {
    boards.bread.visible = true
    tilt = top ? 0.001 : 0.635
    yaw = top ? 0 : -0.36
    const { uno: u, bread: b } = circuit.layout
    target.set((u[0] + b[0]) / 2 - 5.5, 4, (u[1] + b[1]) / 2 - 10)
    scale = Math.min(1, 134 / (Math.abs(u[0] - b[0]) + 68), 122 / (Math.abs(u[1] - b[1]) + 53))
    if (circuit.blocks?.length || circuit.devices?.length || circuit.target === 'esp32') {
      const points = [
        [u[0], u[1], circuit.target === 'esp32' ? 31 : 40, circuit.target === 'esp32' ? 17 : 28],
        [b[0], b[1], 24, 19],
        ...(circuit.blocks ?? []).map((b) => [b.x, b.z, ...blockSize(b).map((n) => n / 2 + 2)]),
        ...(circuit.devices || []).map((d) => [d.x, d.z, 22, 19]),
      ]
      // Use the horizontal extent seen by the rotated camera. The leftmost
      // device and the frontmost device may be on opposite sides of the bench.
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw)
      const horizontal = points.flatMap(([x, z, rx, rz]) => {
        const center = x * cos - z * sin
        const radius = rx * cos + rz * Math.abs(sin)
        return [center - radius, center + radius]
      })
      const left = Math.min(...horizontal),
        right = Math.max(...horizontal)
      const near = Math.min(...points.map(([, z, , r]) => z - r)),
        far = Math.max(...points.map(([, z, , r]) => z + r))
      const z = (near + far) / 2 - 3
      target.set(((left + right) / 2 + z * sin) / cos, 4, z)
      const unit = Math.min(el.clientWidth / 101, el.clientHeight / (el.clientWidth < 500 ? 123 : 110)) || 1
      const width = el.clientWidth / unit,
        height = el.clientHeight / unit
      scale = Math.min(
        1.08,
        (width * 0.94) / (right - left),
        (height * 0.86) / ((far - near) * 0.81 + (right - left) * 0.21),
      )
    }
    zoom(1)
  }
  // Project sockets only when the view changes. The wiring overlay can then track the
  // pointer without raycasting high-poly boards or rebuilding GPU geometry per move.
  const overlay = document.createElement('canvas')
  overlay.className = 'wireOverlay'
  overlay.setAttribute('aria-hidden', 'true')
  el.appendChild(overlay)
  const ctx = overlay.getContext('2d')!
  const selectionColor = getComputedStyle(overlay).getPropertyValue('--secondary').trim()
  type XY = { x: number; y: number }
  type Hit = { obj: T.Group; id: string; index?: number; points: XY[] }
  type Lead = Extract<Connection, { kind: 'module' }>
  type Gesture = Connection | { kind: 'bend'; wire: Part; lead?: Lead }
  let active: Gesture | undefined, hidden: T.Group | undefined
  let sockets = new Map<string, XY>(),
    paths: Hit[] = [],
    used = attached(circuit)
  let dirty = true,
    color = '#ec2722',
    selected = '',
    pointer: XY | undefined
  let viewWidth = 0,
    viewHeight = 0
  const project = (point: T.Vector3) => {
    const p = point.clone().project(camera)
    return { x: ((1 + p.x) * viewWidth) / 2, y: ((1 - p.y) * viewHeight) / 2 }
  }
  const world = (id: string) => new T.Vector3(...endpoint(id, circuit.layout, circuit.target, extra))
  function cache() {
    if (!dirty) return
    dirty = false
    viewWidth = el.clientWidth
    viewHeight = el.clientHeight
    const ratio = Math.min(devicePixelRatio, 2)
    if (
      overlay.width !== Math.round(el.clientWidth * ratio) ||
      overlay.height !== Math.round(el.clientHeight * ratio)
    ) {
      overlay.width = Math.round(el.clientWidth * ratio)
      overlay.height = Math.round(el.clientHeight * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    sockets = new Map(terminalIds.map((id) => [id, project(world(id))]))
    paths = []
    function add(obj: T.Group, id: string, index?: number) {
      if (obj.userData.path) paths.push({ obj, id, index, points: obj.userData.path.map(project) })
    }
    parts.forEach((o, id) => add(o, id))
    cables.forEach((list, id) => list.forEach((o, i) => add(o, id, i)))
    used = attached(circuit)
    shadeCables()
  }
  const distance = (p: XY, q: XY) => Math.hypot(p.x - q.x, p.y - q.y)
  function nearest(p: XY, limit: number) {
    let pin = ''
    for (const [id, s] of sockets) {
      const d = distance(s, p)
      if (d < limit) {
        pin = id
        limit = d
      }
    }
    return pin
  }
  function cableHit(p: XY, touch = false) {
    let best = touch ? 14 : 9,
      hit: Hit | undefined
    // Measure against the entire projected segment, including at maximum zoom.
    for (const h of paths)
      for (let i = 1; i < h.points.length; i++) {
        const a = h.points[i - 1],
          b = h.points[i]
        const dx = b.x - a.x,
          dy = b.y - a.y
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
        if (d < best) {
          best = d
          hit = h
        }
      }
    return hit
  }
  function ring(p: XY, r: number, stroke: string, fill = '#ffffffb0', line = 2) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = line
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
  function handles(hit: Hit) {
    const points = hit.points
    for (const p of hit.index === undefined ? [points[0], points.at(-1)!] : [points[0]]) {
      ring(p, 8, 'white', selectionColor, 2)
      ring(p, 3, 'white', '#fff', 1)
    }
    ring(points[Math.floor(points.length / 2)], 5, '#fff', selectionColor)
  }
  function groundAt(p: XY, y = 0) {
    ray.setFromCamera(new T.Vector2((p.x * 2) / el.clientWidth - 1, 1 - (p.y * 2) / el.clientHeight), camera)
    return ray.ray.intersectPlane(new T.Plane(ground.normal, -y), new T.Vector3())!
  }
  function tip(text: string, p: XY) {
    tooltip.hidden = !text
    if (!text) return
    tooltip.textContent = text
    tooltip.style.left = Math.max(5, Math.min(el.clientWidth - tooltip.offsetWidth - 6, p.x + 16)) + 'px'
    tooltip.style.top = Math.max(6, p.y - 45) + 'px'
  }
  function clearOverlay() {
    ctx.clearRect(0, 0, el.clientWidth, el.clientHeight)
    tooltip.hidden = true
  }
  function cablePin(hit: Hit) {
    if (hit.index === undefined) return hit.obj.userData.part.a as string
    const d: Device = modules.get(hit.id)!.userData.device
    return gpio(d.pins[hit.index], circuit.target || 'uno')
  }
  function probeAt(p: XY, pin: string, hit?: Hit) {
    // A contact takes priority only when the pointer is directly over it.
    if (pin && (!hit || distance(p, sockets.get(pin)!) < 6)) return pin
    if (hit) return cablePin(hit)
    const part = parts.get(objectAt(p))?.userData.part as Part | undefined
    if (!part) return ''
    return distance(p, sockets.get(part.a)!) < distance(p, sockets.get(part.b)!) ? part.a : part.b
  }
  function shadeCables() {
    const part = parts.get(selected)?.userData.part as Part | undefined
    const pin = tool === 'probe' ? selected : part?.kind === 'wire' ? part.a : ''
    for (const hit of paths) {
      const sleeve = hit.obj.userData.sleeve as T.MeshStandardMaterial
      const dim = !!pin && net(cablePin(hit)) !== net(pin)
      if (dim === !!hit.obj.userData.dim) continue
      hit.obj.userData.dim = dim
      sleeve.color.set(dim ? '#b7bec7' : hit.obj.userData.wire.color)
      draw()
    }
  }
  function trace(pin: string) {
    const key = net(pin)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const stroke = (hit: Hit, color: string, width: number) => {
      ctx.beginPath()
      for (const q of hit.points) ctx.lineTo(q.x, q.y)
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
    for (const hit of paths) {
      if (net(cablePin(hit)) !== key) continue
      stroke(hit, '#ffffffeb', 8)
      stroke(hit, selectionColor, 4)
    }
    for (const [id, q] of sockets)
      if (net(id) === key) ring(q, id === pin ? 7 : 4, 'white', selectionColor, 1.5)
    if (sockets.has(pin)) ring(sockets.get(pin)!, 10, selectionColor, 'transparent')
    ctx.restore()
  }
  function paint(p?: XY, touch = false) {
    cache()
    clearOverlay()
    if (!active && tool === 'probe') {
      if (selected) trace(selected)
      if (p) {
        const id = nearest(p, touch ? 23 : 11)
        const hit = cableHit(p, touch)
        const pin = hit && (!id || distance(p, sockets.get(id)!) >= 6) ? cablePin(hit) : id
        if (pin) {
          ring(sockets.get(pin)!, 6, selectionColor)
          tip(terminalName(pin, circuit.blocks) + ' · Trace connection', p)
        }
      }
      return
    }
    if (!active && selected) {
      const wire = parts.get(selected)?.userData.part as Part | undefined
      if (wire?.kind === 'wire') trace(wire.a)
      for (const hit of paths) if (hit.id === selected) handles(hit)
    }
    if (!p) return
    const pin = nearest(p, touch ? 23 : active || tool === 'wire' ? 17 : 10)
    const wire = !active && tool === 'select' ? cableHit(p, touch) : undefined
    if (wire) handles(wire)
    const snap = sockets.get(pin)
    const error =
      active && active.kind !== 'bend'
        ? connectionError(circuit, active, pin, used)
        : used.has(pin)
          ? 'Occupied'
          : ''
    if (active) {
      const edit = active
      if (edit.kind === 'module') {
        const target = circuit.target || 'uno'
        for (const n of allowed(edit.device.model, target, edit.index)) {
          const id = gpio(n, target)
          const point = sockets.get(id)
          if (point && !used.has(id) && id !== pin) ring(point, 4, '#fff', '#168455', 1.25)
        }
      }
      const lead = edit.kind === 'module' ? edit : edit.kind === 'bend' ? edit.lead : undefined
      const route =
        edit.kind === 'bend'
          ? bendAt(edit.wire, p)
          : edit.kind === 'end'
            ? edit.wire.bend
            : (lead?.device.bends?.[lead.index] ?? undefined)
      const to = snap ? world(pin) : groundAt(p, 7)
      const origin =
        edit.kind === 'new'
          ? edit.from
          : edit.kind === 'module' || (edit.kind === 'end' && edit.side === 'a')
            ? pin
            : edit.wire.a
      const a = edit.kind === 'module' || (edit.kind === 'end' && edit.side === 'a') ? to : world(origin)
      let b = to
      if (lead) {
        const { device, index } = lead
        b = modules
          .get(device.id)!
          .userData.ends[index].clone()
          .add(new T.Vector3(device.x, 0, device.z))
      } else if (edit.kind === 'bend' || (edit.kind === 'end' && edit.side === 'a')) b = world(edit.wire.b)
      const lineColor =
        edit.kind === 'new' ? edit.color : edit.kind === 'module' ? signalColors[edit.index] : edit.wire.color
      const curve = wireCurve(a, b, origin, route, !!lead)
      const points = curve.getPoints(40).map(project)
      ctx.beginPath()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      points.forEach((q) => ctx.lineTo(q.x, q.y))
      ctx.lineWidth = 8
      ctx.strokeStyle = '#ffffffcc'
      ctx.stroke()
      ctx.lineWidth = 5
      ctx.strokeStyle = lineColor
      ctx.stroke()
      for (const pos of [project(a), project(b)]) ring(pos, 6, '#fff', lineColor)
      if (edit.kind === 'bend') {
        ring(points[20], 6, '#fff', selectionColor)
        tip('Reroute wire', p)
        return
      }
      if (!pin) {
        tip(edit.kind === 'module' ? 'Choose a compatible GPIO' : 'Drop on a socket', p)
        return
      }
    }
    if (
      snap &&
      (active || tool === 'wire' || tool === 'led' || tool === 'resistor' || (tool === 'select' && !wire))
    ) {
      const tint = error ? '#cf382b' : active ? '#12804f' : selectionColor
      for (const id of holes[pin] ? strip(pin) : breadStrip(pin, circuit.blocks))
        ring(sockets.get(id)!, 4, selectionColor + '99', selectionColor + '55', 1)
      ring(snap, 8, 'white', tint, 2)
      ring(snap, 3, '#fff', '#fff', 1)
      tip(
        terminalName(label(pin), circuit.blocks) +
          (error ? ' · ' + error : active ? ' · Connect' : tool === 'select' ? ' · Drag to wire' : ''),
        p,
      )
    } else if (wire) {
      if (wire.index !== undefined) {
        const d: Device = modules.get(wire.id)!.userData.device
        const name = signalNames(d.model)[wire.index]
        const pin = gpio(d.pins[wire.index], circuit.target || 'uno')
        const action = distance(p, wire.points[0]) <= (touch ? 20 : 13) ? 'Move plug' : 'Drag to bend'
        tip(d.model + ' ' + name + ' → ' + pin + ' · ' + action, p)
        return
      }
      const part = wire.obj.userData.part
      const plug =
        part && Math.min(distance(p, wire.points[0]), distance(p, wire.points.at(-1)!)) <= (touch ? 20 : 13)
      tip(
        terminalName(label(part.a), circuit.blocks) +
          ' → ' +
          terminalName(label(part.b), circuit.blocks) +
          (plug ? ' · Drag plug to move' : ' · Drag to bend'),
        p,
      )
    }
  }
  function restore() {
    if (hidden) {
      hidden.visible = true
      hidden = undefined
      draw()
    }
    active = undefined
    actions.wiring('')
    clearOverlay()
  }
  function startWire(g: Gesture) {
    active = g
    const lead = g.kind === 'module' ? g : g.kind === 'bend' ? g.lead : undefined
    hidden = lead
      ? cables.get(lead.device.id)?.[lead.index]
      : g.kind === 'bend' || g.kind === 'end'
        ? parts.get(g.wire.id)
        : undefined
    if (hidden) {
      hidden.visible = false
      draw()
    }
    actions.wiring(
      g.kind === 'new'
        ? label(g.from) + ' → Choose a socket'
        : g.kind === 'module'
          ? 'Move ' + g.device.model + ' signal'
          : g.kind === 'bend'
            ? 'Drag to bend · Esc to cancel'
            : 'Move plug · Esc to cancel',
    )
  }
  function bendAt(part: Part, p: XY): [number, number] {
    const delta = groundAt(p).sub(down!.pos)
    const limit = (n: number) => Math.min(120, Math.max(-120, n))
    return [limit((part.bend?.[0] || 0) + delta.x), limit((part.bend?.[1] || 0) + delta.z)]
  }
  function gesture(p: XY, pin: string, hit?: Hit): Gesture | undefined {
    const max = down?.touch ? 20 : 13
    // Exact socket wins over a cable crossing it in wire mode.
    if (pin && tool === 'wire' && !used.has(pin)) return { kind: 'new', from: pin, color }
    for (const h of paths) {
      const a = h.points[0],
        b = h.points.at(-1)!
      const part = h.obj.userData.part as Part | undefined
      if (part) {
        const side = distance(a, p) < distance(b, p) ? 'a' : 'b'
        if (pin === part.a || pin === part.b)
          return { kind: 'end', wire: part, side: pin === part.a ? 'a' : 'b' }
        if (h === hit && Math.min(distance(a, p), distance(b, p)) <= max)
          return { kind: 'end', wire: part, side }
      } else if (h.index !== undefined) {
        const device = modules.get(h.id)!.userData.device
        if (
          pin === gpio(device.pins[h.index], circuit.target || 'uno') ||
          (h === hit && distance(a, p) < max)
        )
          return { kind: 'module', device, index: h.index }
      }
    }
    if (hit?.index !== undefined)
      return {
        kind: 'bend',
        wire: hit.obj.userData.wire,
        lead: { kind: 'module', device: modules.get(hit.id)!.userData.device, index: hit.index },
      }
    if (hit?.obj.userData.part) return { kind: 'bend', wire: hit.obj.userData.part }
    if (pin && !used.has(pin)) return { kind: 'new', from: pin, color }
  }
  function coords(e: PointerEvent | WheelEvent) {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function objectAt(p: XY) {
    groundAt(p)
    let obj = ray
      .intersectObjects(
        [...Object.values(boards), ...parts.values(), ...modules.values(), ...blocks.values()],
        true,
      )
      .find((h) => h.object.castShadow)?.object
    while (obj && !obj.userData.key) obj = obj.parent || undefined
    return (obj?.userData.key || '') as string
  }
  let down: {
    start: XY
    pos: T.Vector3
    pin: string
    key: string
    gesture?: Gesture
    original: Circuit
    button: number
    tilt: number
    yaw: number
    id: number
    touch: boolean
    pending: boolean
  } | null = null
  let moved = false,
    moveFrame = 0,
    latest: PointerEvent | undefined
  function cancel() {
    cancelAnimationFrame(moveFrame)
    moveFrame = 0
    latest = undefined
    if (down && down.original !== circuit) update(down.original)
    down = null
    pointer = undefined
    moved = false
    restore()
    paint()
  }
  function move(e: PointerEvent) {
    const p = coords(e)
    pointer = p
    cache()
    const touch = e.pointerType === 'touch'
    if (!down) {
      paint(p, touch)
      const socket = nearest(p, 11),
        hit = cableHit(p, touch)
      canvas.style.cursor =
        tool === 'pan'
          ? 'grab'
          : active || tool === 'probe' || tool === 'wire' || tool === 'led' || tool === 'resistor'
            ? 'crosshair'
            : hit
              ? 'move'
              : socket
                ? 'crosshair'
                : 'grab'
      return
    }
    if (e.pointerId !== down.id) return
    const dx = p.x - down.start.x,
      dy = p.y - down.start.y
    if (!moved && Math.hypot(dx, dy) < (touch ? 6 : 3)) return
    if (!moved && !active && down.gesture && !e.shiftKey) startWire(down.gesture)
    moved = true
    clearOverlay()
    if (active) {
      paint(p, touch)
      return
    }
    const { original, key } = down
    if (tool === 'pan' || down.button === 1 || e.shiftKey) {
      target.add(down.pos.clone().sub(groundAt(p)))
      view()
    } else if (tool === 'select' && down.button === 0 && blocks.has(key)) {
      const delta = groundAt(p).sub(down.pos)
      update({
        ...original,
        blocks: original.blocks!.map((b) =>
          b.id === key ? { ...b, x: b.x + delta.x, z: b.z + delta.z } : b,
        ),
      })
    } else if (tool === 'select' && down.button === 0 && modules.has(key)) {
      const delta = groundAt(p).sub(down.pos)
      update({
        ...original,
        devices: original.devices!.map((d) =>
          d.id === key ? { ...d, x: d.x + delta.x, z: d.z + delta.z } : d,
        ),
      })
    } else if (tool === 'select' && down.button === 0 && (key === 'uno' || key === 'bread')) {
      const [x, z] = original.layout[key],
        d = groundAt(p).sub(down.pos)
      update({ ...original, layout: { ...original.layout, [key]: [x + d.x, z + d.z] } })
    } else {
      yaw = down.yaw - dx * 0.009
      tilt = Math.max(0.001, Math.min(1.38, down.tilt - dy * 0.008))
      view()
    }
  }
  tooltip.hidden = true
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (down) return
    if (e.button === 2 && active) {
      cancel()
      return
    }
    cache()
    canvas.setPointerCapture(e.pointerId)
    const p = coords(e),
      touch = e.pointerType === 'touch'
    const pin = nearest(p, touch ? 23 : tool === 'select' ? 10 : 17)
    const h = cableHit(p, touch)
    moved = false
    down = {
      start: p,
      pos: groundAt(p),
      pin,
      key: h?.id || objectAt(p),
      original: circuit,
      button: e.button,
      tilt,
      yaw,
      id: e.pointerId,
      touch,
      pending: !!active,
    }
    if (!active && e.button === 0 && (tool === 'wire' || tool === 'select')) down.gesture = gesture(p, pin, h)
    paint(p, touch)
  }
  canvas.onpointermove = (e) => {
    latest = e
    if (!moveFrame)
      moveFrame = requestAnimationFrame(() => {
        moveFrame = 0
        if (latest) move(latest)
      })
  }
  canvas.onpointerup = (e) => {
    if (!down || e.pointerId !== down.id) return
    cancelAnimationFrame(moveFrame)
    moveFrame = 0
    latest = undefined
    if (distance(coords(e), down.start) >= (down.touch ? 6 : 3) || moved) move(e)
    const p = coords(e),
      d = down
    if (active) {
      const edit = active
      const pin = nearest(p, d.touch ? 23 : 17)
      if (edit.kind === 'bend') {
        const bend = bendAt(edit.wire, p)
        restore()
        if (edit.lead) {
          const { device, index } = edit.lead
          const bends = device.pins.map((_, i) => (i === index ? bend : (device.bends?.[i] ?? null)))
          actions.move({
            ...circuit,
            devices: circuit.devices!.map((d) => (d.id === device.id ? { ...d, bends } : d)),
          })
        } else
          actions.move({
            ...circuit,
            parts: circuit.parts.map((w) => (w.id === edit.wire.id ? { ...w, bend } : w)),
          })
      } else {
        const problem = connectionError(circuit, edit, pin, used)
        const same = edit.kind === 'new' && pin === edit.from
        if (!problem) {
          const next = connect(circuit, edit, pin)
          restore()
          if (next !== circuit) {
            actions.move(next)
            if (edit.kind === 'module')
              actions.feedback('Signal moved to ' + pin + ' · Update or regenerate the sketch')
          }
        } else if (d.pending && !moved && pin && !same) {
          actions.feedback(problem + ' · Choose another socket')
        } else {
          restore()
          if (!same && pin) actions.feedback(problem + ' · Connection unchanged')
        }
      }
    } else if (moved) {
      if (circuit !== d.original) actions.move(circuit)
    } else if (d.button === 0) {
      if (tool === 'wire' && d.gesture && d.gesture.kind !== 'bend') startWire(d.gesture)
      else if (tool === 'wire') actions.feedback(d.pin ? 'Socket occupied' : 'Choose a socket')
      else if (tool === 'probe') actions.click(d.key, probeAt(p, d.pin, cableHit(p, d.touch)))
      else actions.click(d.key, d.pin)
    }
    down = null
    pointer = undefined
    paint(active ? p : undefined)
  }
  canvas.onpointercancel = cancel
  canvas.onlostpointercapture = () => {
    if (down) cancel()
  }
  canvas.onpointerleave = () => {
    if (!down) {
      cancelAnimationFrame(moveFrame)
      moveFrame = 0
      pointer = undefined
      paint()
    }
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    if (down) return
    const p = coords(e),
      before = groundAt(p)
    zoom(Math.exp(-e.deltaY * 0.0014))
    target.add(before.sub(groundAt(p)))
    view()
    paint(p)
  }
  resize()
  update(initial)
  fit()
  light({})
  progress(79, 'Compiling materials and shaders…')
  await Promise.all([renderer.compileAsync(scene, camera), document.fonts.ready])
  renderer.render(scene, camera)
  progress(96, 'Rendering the first frame…')
  if (device) {
    await device.queue.onSubmittedWorkDone()
    const error = await device.popErrorScope()
    if (error) {
      disposeObject(scene, true)
      environment.dispose()
      renderer.dispose()
      el.replaceChildren()
      return createScene(el, initial, actions, true)
    }
  }
  await new Promise(requestAnimationFrame)
  ready = true
  const observer = new ResizeObserver(resize)
  observer.observe(el)
  return {
    world(view){
      worldView=view
      overlay.hidden=!!view
      overlay.style.display=view?'none':''
      tooltip.style.visibility=view?'hidden':''
      draw()
    },
    pick:(x,y)=>arena?.pick(x,y),
    zoom,
    fit,
    lessonView(focus) {
      fit()
      if (focus === 'all') return
      boards.bread.visible = focus !== 'uno'
      const [x,z] = circuit.layout[focus]
      target.set(x, 6, z)
      tilt = focus === 'bread' ? 0.34 : 0.55
      yaw = focus === 'bread' ? -0.08 : -0.36
      scale = focus === 'bread' ? 1.82 : 1.03
      view()
    },
    lessonPoint(pin) {
      cache()
      return project(world(pin))
    },
    update,
    light,
    animate,
    backend: gpu ? 'WebGPU' : 'WebGL 2',
    cancel,
    tool(t, id, shade) {
      if (tool !== t) cancel()
      tool = t
      selected = id
      shadeCables()
      color = shade
      if (active?.kind === 'new') active.color = color
      paint(pointer)
    },
    destroy() {
      arena?.dispose()
      ready = false
      observer.disconnect()
      cancelAnimationFrame(moveFrame)
      cancelAnimationFrame(frame)
      disposeObject(scene, true)
      environment.dispose()
      renderer.dispose()
      el.replaceChildren()
    },
  }
}
