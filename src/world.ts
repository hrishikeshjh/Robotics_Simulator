import { resolveMounts, wheels as wheelLayout, steering } from './assembly'
import { standardChassis, sonarOrigin } from './chassis'
import * as T from 'three/webgpu'
import { terrain, walls, type Course, type Pose, type XY } from './rover'
export type WorldView = { course: Course; pose: Pose; camera: 'Arena' | 'Follow' | 'Top' }
export function makeWorld(environment: T.Texture) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-125, 125, 90, -90, 0.1, 1000)
  scene.environment = environment
  scene.environmentIntensity = 0.47
  scene.background = new T.Color(0xe4e8ee)
  const light = new T.DirectionalLight(0xfff5e7, 2.05)
  light.position.set(-70, 194, -94)
  light.castShadow = true
  Object.assign(light.shadow.camera, { near: 1, far: 420, left: -150, right: 150, top: 150, bottom: -150 })
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.mapSize.set(2048, 2048)
  light.shadow.bias = -0.0003
  light.shadow.normalBias = 0.08
  scene.add(light, new T.HemisphereLight(0xeef6ff, 0xb0bbca, 1.2))
  const materials = new Map<number, T.MeshStandardMaterial>()
  const cube = new T.BoxGeometry(),
    round = new T.CylinderGeometry(1, 1, 1, 32)
  function shape(
    parent: T.Object3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    cylinder = false,
  ) {
    let mat = materials.get(color)
    if (!mat) {
      mat = new T.MeshStandardMaterial({ color, metalness: color === 0xadb9c7 ? 0.6 : 0.1, roughness: 0.53 })
      materials.set(color, mat)
    }
    const obj = new T.Mesh(cylinder ? round : cube, mat)
    obj.scale.set(w, h, d)
    obj.castShadow = true
    obj.receiveShadow = true
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  const rover = new T.Group(),
    obstacles = new T.Group()
  scene.add(rover, obstacles)
  const blue = 0x1252ed,
    black = 0x18212d,
    orange = 0xff6924,
    silver = 0xadb9c7
  const defaults = standardChassis()
  const deck = new T.Group(),
    battery = new T.Group()
  rover.add(deck, battery)
  const rearLights: T.Object3D[] = []
  shape(battery, black, -2, 5, 0, 10, 2.1, 8)
  for (const z of [-2, 2]) {
    const cell = shape(battery, 0x277dcc, -2, 6.7, z, 1.45, 9, 1.45, true)
    cell.rotation.z = Math.PI / 2
    shape(battery, silver, 2.6, 6.7, z, 1, 0.45, 1, true).rotation.z = Math.PI / 2
  }
  const sonar = new T.Group()
  sonar.position.x = 7
  rover.add(sonar)
  shape(sonar, blue, 0, 6, 0, 0.8, 5.4, 11)
  const wheels: T.Group[] = []
  for (const side of [-1, 1]) {
    const z = side * 7.5
    const wheel = new T.Group()
    wheel.position.set(0, 3.2, z)
    rover.add(wheel)
    wheels.push(wheel)
    shape(wheel, black, 0, 0, 0, 3.2, 3, 3.2, true).rotation.x = Math.PI / 2
    shape(wheel, orange, 0, 0, side * 1.55, 2.05, 0.3, 2.05, true).rotation.x = Math.PI / 2
    shape(wheel, silver, 0, 0, side * 1.8, 0.7, 0.4, 0.7, true).rotation.x = Math.PI / 2
    for (let j = 0; j < 14; j++) {
      const a = (Math.PI * j) / 7
      shape(wheel, 0x303b45, Math.cos(a) * 3.12, Math.sin(a) * 3.12, 0, 0.39, 0.64, 3.12).rotation.z = a
    }
    shape(sonar, silver, 1, 6, side * 2.8, 1.97, 2.2, 1.97, true).rotation.z = Math.PI / 2
    shape(sonar, black, 2.15, 6, side * 2.8, 1.56, 0.16, 1.56, true).rotation.z = Math.PI / 2
    rearLights.push(shape(rover, orange, -8.6, 4, side * 4, 0.5, 1.5, 2.1))
  }
  for (const wheel of wheels.slice()) {
    const copy = wheel.clone()
    rover.add(copy)
    wheels.push(copy)
  }
  const arms = new T.Group()
  rover.add(arms)
  // Project the sonar bearing on the road, including raised sections.
  const beam = new T.Mesh(
    new T.PlaneGeometry(1, 1, 100, 1),
    new T.MeshBasicMaterial({ color: 0xff6723, side: T.DoubleSide }),
  )
  beam.frustumCulled = false
  scene.add(beam)
  const fanSteps = 24,
    fanDepth = 48
  const fan = new T.Mesh(
    new T.PlaneGeometry(1, 1, fanSteps, fanDepth),
    new T.MeshBasicMaterial({
      color: 0xff942e,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  fan.frustumCulled = false
  scene.add(fan)
  const sensors = [-1.8, 1.8].map((z) => {
    const sensor = shape(rover, 0x20b883, 8, 0.4, z, 1.25, 0.3, 1.25, true)
    // Each sensor changes independently. Do not mutate the shared palette entry.
    sensor.material = sensor.material.clone()
    return sensor
  })
  const board = document.createElement('canvas')
  board.width = 1760
  board.height = 1200
  const ctx = board.getContext('2d')!
  const texture = new T.CanvasTexture(board)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const surface = new T.Mesh(
    new T.PlaneGeometry(220, 150, 220, 1),
    new T.MeshStandardMaterial({ map: texture, color: 0xb4bbc1 }),
  )
  surface.rotation.x = -Math.PI / 2
  surface.receiveShadow = true
  scene.add(surface)
  shape(scene, 0x96a4b5, 0, -2, 0, 224, 3.9, 154)
  let assembly = ''
  function buildDeck(c: Course) {
    const d = c.chassis ?? defaults
    const key = JSON.stringify(d)
    if (assembly === key) return
    assembly = key
    deck.clear()
    d.panels.forEach((p, i) => {
      shape(deck, i % 2 ? 0x2445a0 : blue, p.x, 3.4 + i * 0.025, p.z, p.length, 1.3, p.width)
    })
    arms.clear()
    for (const j of d.joints ?? []) {
      const link = new T.Group()
      arms.add(link)
      shape(link, orange, j.length / 2, 0, 0, Math.max(0.2, j.length), 0.55, 1)
      shape(link, silver, 0, 0, 0, 0.8, 1, 0.8, true)
      if (!['sonar', 'line-left', 'line-right', 'U1'].includes(j.id)) {
        shape(link, 0x098877, j.length, 0.55, 0, 3, 0.5, 3.8)
        shape(link, black, j.length, 1, 0, 1.8, 0.55, 1.8)
      }
    }
    battery.position.set(d.batteryX + 2, 0, d.batteryZ)
    wheels.forEach((w, i) => {
      if (i > 1) return
      const side = i ? 1 : -1
      w.position.z = (side * d.track) / 2
      const base = d.panels[0]
      rearLights[i].position.set(base.x - base.length / 2 - 0.1, 4, base.z + (side * base.width) / 3)
    })
  }
  let geometry = ''
  function updateCourse(c: Course) {
    const key = JSON.stringify([c.wall, c.line, c.obstacles, c.start, c.rampHeight, c.rampX])
    if (key === geometry) return
    geometry = key
    const positions = surface.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) positions.setZ(i, terrain(c, positions.getX(i)).height)
    positions.needsUpdate = true
    surface.geometry.computeVertexNormals()
    surface.geometry.computeBoundingSphere()
    ctx.setTransform(8, 0, 0, 8, 880, 600)
    ctx.fillStyle = '#fafbf9'
    ctx.fillRect(-110, -75, 220, 150)
    if (c.rampHeight) {
      const x = c.rampX ?? 0
      ctx.fillStyle = '#e5eeff'
      ctx.fillRect(x - 38, -75, 76, 150)
      ctx.fillStyle = '#456cb4'
      ctx.font = 'bold 3px monospace'
      ctx.fillText('RAMP +' + c.rampHeight + ' CM', x - 10, 55)
    }
    ctx.strokeStyle = '#dce4eb'
    ctx.lineWidth = 0.13
    for (let x = -110; x <= 110; x += 10) {
      ctx.beginPath()
      ctx.moveTo(x, -75)
      ctx.lineTo(x, 75)
      ctx.stroke()
    }
    for (let z = -70; z <= 70; z += 10) {
      ctx.beginPath()
      ctx.moveTo(-110, z)
      ctx.lineTo(110, z)
      ctx.stroke()
    }
    ctx.fillStyle = '#235ced'
    ctx.font = 'bold 5px sans-serif'
    ctx.fillText('SIMTRONIX   /   01', -99, -57)
    ctx.font = 'bold 3px monospace'
    ctx.fillText('220 × 150 CM', 72, 64)
    ctx.fillStyle = '#e4ecff'
    const [x0, z0] = c.start ?? [-80, 0, 0]
    ctx.fillRect(x0 - 14, z0 - 15, 28, 30)
    ctx.fillStyle = '#2155d0'
    ctx.fillText('START', x0 - 5, z0 + 20)
    ctx.lineWidth = 4.8
    ctx.strokeStyle = '#222a35'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (const [x, z] of c.line) ctx.lineTo(x, z)
    ctx.stroke()
    const last = c.line.at(-1)
    if (last && c.line.length > 1) {
      ctx.strokeStyle = '#0a9e68'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(last[0], last[1], 10, 0, Math.PI * 2)
      ctx.stroke()
    }
    texture.needsUpdate = true
    obstacles.clear()
    walls(c).forEach(({ x, z, w, d }, i) => {
      const h = (i < 4 ? 4 : 14) + terrain(c, x).height
      shape(obstacles, i < 4 ? 0x55627a : orange, x, h / 2, z, w, h, d)
      if (i >= 4)
        for (let k = -d / 2 + 3; k < d / 2; k += 6)
          shape(obstacles, 0xffdfbb, x, h + 0.03, z + k, w, 0.1, 2.5)
    })
  }
  const ray = new T.Raycaster()
  return {
    render(renderer: T.WebGPURenderer, view: WorldView, w: number, h: number) {
      const { pose: p, course: c } = view
      buildDeck(c)
      updateCourse(c)
      const road = terrain(c, p.x)
      rover.position.set(p.x, road.height, p.z)
      rover.rotation.set(0, -p.yaw, Math.atan(road.slope), 'ZYX')
      const d = c.chassis ?? defaults
      const layout = wheelLayout(d.drive)
      const mounts = resolveMounts(d, p.angles)
      d.joints?.forEach((j, i) => {
        const m = mounts.get(j.id)!
        const arm = arms.children[i]
        arm.position.set(m.pivotX, j.height, m.pivotZ)
        arm.rotation.y = -m.angle
      })
      const bat = mounts.get('U1')
      battery.rotation.y = -(bat?.angle ?? 0)
      battery.position.set(
        (bat?.x ?? d.batteryX) + 2 * Math.cos(battery.rotation.y),
        (d.joints?.find((j) => j.id === 'U1')?.height ?? 5) - 5,
        (bat?.z ?? d.batteryZ) - 2 * Math.sin(battery.rotation.y),
      )
      wheels.forEach((wheel, i) => {
        wheel.visible = !!layout[i]
        if (!layout[i]) return
        const { x, side } = layout[i]
        wheel.position.set(x, c.radius, (side * d.track) / 2)
        const turns = side === 0 ? (p.turns[0] + p.turns[1]) / 2 : p.turns[side < 0 ? 0 : 1]
        wheel.rotation.set(0, side === 0 ? -steering(d.drive, p.angles) : 0, -turns * Math.PI * 2, 'YXZ')
        wheel.scale.set(c.radius / 3.2, c.radius / 3.2, 1)
      })
      sensors.forEach((v, i) => {
        const id = i ? 'line-right' : 'line-left',
          m = mounts.get(id)
        v.position.set(
          m?.x ?? c.offset,
          d.joints?.find((j) => j.id === id)?.height ?? 0.4,
          m?.z ?? (i - 0.5) * (c.spacing ?? 3.6),
        )
        v.material.color.setHex(p.ir[i] ? 0x14d693 : 0xe85e25)
      })
      const head = mounts.get('sonar')
      sonar.rotation.y = -(((c.sonarAngle ?? 0) + p.pan) * Math.PI) / 180
      sonar.position.set(
        head?.x ?? d.sonarX,
        (d.joints?.find((j) => j.id === 'sonar')?.height ?? 6) - 6,
        head?.z ?? d.sonarZ,
      )
      const origin = sonarOrigin(p, d, head)
      const points = beam.geometry.attributes.position
      const angle = p.yaw - sonar.rotation.y
      // All rays depart from the same transducer face, including off-axis echoes.
      const faceX = origin.x + 2 * Math.cos(angle),
        faceZ = origin.z + 2 * Math.sin(angle)
      const dx = Math.cos(angle + p.echoOffset),
        dz = Math.sin(angle + p.echoOffset)
      beam.visible = !c.manual
      const width = ((c.sonarWidth ?? 0) * Math.PI) / 180
      fan.visible = !c.manual && width > 0
      if (fan.visible) {
        const vertices = fan.geometry.attributes.position
        for (let col = 0; col <= fanSteps; col++) {
          const theta = angle + width * (col / fanSteps - 0.5)
          const ux = Math.cos(theta),
            uz = Math.sin(theta)
          for (let row = 0; row <= fanDepth; row++) {
            const r = (p.range * row) / fanDepth
            const x = faceX + r * ux
            vertices.setXYZ(row * (fanSteps + 1) + col, x, terrain(c, x).height + 0.15, faceZ + r * uz)
          }
        }
        vertices.needsUpdate = true
      }
      for (let i = 0; i < points.count; i++) {
        const d = (p.range * (i % 101)) / 100
        const offset = i >= 101 ? 0.23 : -0.23
        const x = faceX + dx * d - dz * offset
        const z = faceZ + dz * d + dx * offset
        points.setXYZ(i, x, terrain(c, x).height + 0.22, z)
      }
      points.needsUpdate = true
      const top = view.camera === 'Top',
        follow = view.camera === 'Follow'
      const target = follow ? rover.position : new T.Vector3(0, 0, 0)
      const aspect = w / Math.max(h, 1)
      const span = follow
        ? Math.max(44, 52 / aspect)
        : Math.max(top ? 96 : 89, (top ? 121 : 139) / aspect) * (h < 460 ? 1.17 : 1)
      camera.left = -span * aspect
      camera.right = span * aspect
      camera.top = span
      camera.bottom = -span
      camera.position.copy(target).add(top ? new T.Vector3(0, 310, 0.01) : new T.Vector3(-46, 243, 180))
      if (h < 460) {
        camera.top -= span * 0.065
        camera.bottom -= span * 0.065
      }
      camera.lookAt(target)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      renderer.render(scene, camera)
    },
    pick(x: number, y: number): XY | undefined {
      ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), camera)
      const hit = ray.intersectObject(surface, false)[0]?.point
      if (hit && Math.abs(hit.x) < 110 && Math.abs(hit.z) < 75) return [Math.round(hit.x), Math.round(hit.z)]
    },
    dispose() {
      sensors.forEach((sensor) => sensor.material.dispose())
      fan.geometry.dispose()
      fan.material.dispose()
      beam.geometry.dispose()
      beam.material.dispose()
      cube.dispose()
      round.dispose()
      texture.dispose()
      surface.geometry.dispose()
      surface.material.dispose()
      materials.forEach((m) => m.dispose())
      light.shadow.dispose()
    },
  }
}
