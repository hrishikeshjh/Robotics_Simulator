import { blockSize, localPin, family, type Block } from './blocks'
import { isLogic, packagePin } from './logic'
import { isBasic, espRows, gpio, signalNames, isDHT, isMQ, type Device, type Target } from './hardware'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { wireOffset } from './routing'
import { headers, sockets, holes, label, endpoint, type Part, type Layout, type Point } from './circuit'

const pi = Math.PI
const mat = (color: string, metalness = 0, roughness = 0.53) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const silver = mat('#ded9d1', 0.88, 0.24),
  tin = mat('#ccc5ba', 0.78, 0.34),
  gold = mat('#eeb65c', 0.73, 0.3),
  black = mat('#111014', 0.1, 0.46),
  chip = mat('#232126', 0.14, 0.58),
  voidMat = mat('#080708'),
  white = mat('#eee9df'),
  blue = mat('#004571', 0.12, 0.68),
  red = mat('#cb2314')
// Subtle manufactured finishes at macro scale. Reuse the maps across batches.
function finish(m: T.MeshStandardMaterial, amount: number, brushed = false) {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  let state = 917
  function noise() {
    state = Math.imul(state, 16807) >>> 0
    return state / 4294967296
  }
  for (let y = 0; y < size; y++) {
    const streak = brushed ? noise() * 0.45 : 0
    for (let x = 0; x < size; x++) {
      const shade = 255 - amount * (noise() + streak)
      pixels.set([shade, shade, shade, 255], (y * size + x) * 4)
    }
  }
  const t = new T.DataTexture(pixels, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.repeat.set(brushed ? 1 : 3, brushed ? 2 : 3)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipMapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  m.map = t
}
finish(silver, 62, true)
finish(tin, 50, true)
finish(chip, 49)
finish(black, 33)
finish(blue, 42)
const group = () => new T.Group()
const mesh = (g: T.Group, geometry: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
  const o = new T.Mesh(geometry, m)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  g.add(o)
  return o
}
function box(
  g: T.Group,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) {
  return mesh(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), m, x, y, z)
}
function cyl(g: T.Group, m: T.Material, x: number, y: number, z: number, r: number, h: number, axis = 'y') {
  const o = mesh(g, new T.CylinderGeometry(r, r, h, 32), m, x, y, z)
  if (axis === 'x') o.rotation.z = pi / 2
  if (axis === 'z') o.rotation.x = pi / 2
  return o
}
type Pen = CanvasRenderingContext2D
function texture(w: number, h: number, draw: (c: Pen) => void, density = 32) {
  const el = document.createElement('canvas')
  el.width = Math.round(w * density)
  el.height = Math.round(h * density)
  const c = el.getContext('2d')!
  c.scale(el.width / w, el.height / h)
  c.translate(w / 2, h / 2)
  draw(c)
  const t = new T.CanvasTexture(el)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}
function print(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  draw: (c: Pen) => void,
  density = 40,
) {
  const m = new T.MeshStandardMaterial({
    map: texture(w, d, draw, density),
    roughness: 0.57,
    transparent: true,
    depthWrite: false,
  })
  m.userData.dynamic = true
  const o = mesh(g, new T.PlaneGeometry(w, d), m, x, y, z)
  o.rotation.x = -pi / 2
  o.castShadow = false
  return o
}
function text(
  c: Pen,
  value: string,
  x: number,
  z: number,
  size: number,
  color = '#fff',
  angle = 0,
  bold = 700,
) {
  c.save()
  c.translate(x, z)
  c.rotate(angle)
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = bold + ' ' + size + 'px Arial, sans-serif'
  c.fillText(value, 0, 0)
  c.restore()
}
function shade(c: Pen, x: number, z: number, w: number, d: number, strength = 0.65) {
  c.save()
  c.shadowColor = 'rgba(16,10,8,' + strength + ')'
  c.shadowBlur = c.getTransform().a * 0.85
  c.shadowOffsetY = c.getTransform().a * 0.33
  c.fillStyle = 'rgba(0,0,0,.85)'
  c.fillRect(x - w / 2, z - d / 2, w, d)
  c.restore()
}
// Batch stationary details by finish, keeping selectable parts separate.
function batch(g: T.Group) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>()
  for (const o of [...g.children]) {
    if (!(o instanceof T.Mesh) || o.material.transparent) continue
    o.updateMatrix()
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    geo.applyMatrix4(o.matrix)
    if (!buckets.has(o.material)) buckets.set(o.material, [])
    buckets.get(o.material)!.push(geo)
    g.remove(o)
  }
  for (const [m, list] of buckets) mesh(g, mergeGeometries(list), m, 0, 0, 0)
  return g
}
function pcb(c: Pen) {
  // Copper traces, solder mask grain and component contact shading.
  let seed = 173
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 145; i++) {
    const x = rand() * 60 - 30,
      z = rand() * 42 - 21,
      dir = rand() > 0.5 ? 1 : -1
    c.strokeStyle = i % 2 ? '#61b7e42e' : '#001b3f59'
    c.lineWidth = 0.12
    const u = x + dir * rand() * 6
    c.beginPath()
    c.moveTo(x, z)
    c.lineTo(u, z)
    c.lineTo(u + dir * 2, z + 2)
    c.lineTo(u + dir * 2, z + 4)
    c.stroke()
    if (i % 3 === 0) {
      c.fillStyle = '#072c45'
      c.beginPath()
      c.arc(x, z, 0.18, 0, pi * 2)
      c.fill()
    }
  }
  for (let i = 0; i < 32000; i++) {
    c.fillStyle = i % 2 ? '#fff2' : '#0002'
    c.fillRect(rand() * 67 - 33.5, rand() * 51 - 25.5, 0.045, 0.045)
  }
  for (const [x, z, w, h] of [
    [-28, -7, 14, 12],
    [-28, 16, 13, 9],
    [9, 8, 35, 10],
    [-15, -6, 6, 6],
    [-26, -21, 6, 5],
    [30, -8, 5, 8],
    [-15, 18, 11, 5],
  ])
    shade(c, x, z, w, h)
  headers.forEach((list, i) => {
    const rear = i < 2
    shade(c, sockets[list[0]][0] + (list.length - 1) * 1.27, rear ? -23.15 : 23.15, list.length * 2.54, 2.45)
    list.forEach((pin) => {
      const [x, , z] = sockets[pin]
      text(
        c,
        label(pin).replace(/^D/, '').replace('3V3', '3.3V'),
        x,
        z + (rear ? 4.4 : -4.3),
        1.26,
        'white',
        -pi / 2,
      )
    })
  })
  text(c, 'DIGITAL (PWM~)', 7, -15.25, 1.55)
  text(c, 'POWER', 3.2, 15.1, 1.4)
  text(c, 'ANALOG IN', 22.5, 15.1, 1.4)
  c.strokeStyle = 'white'
  c.lineWidth = 0.22
  for (const [x, z, w] of [
    [-12, -14, 43],
    [-7, 14.35, 19],
    [15, 14.35, 16],
  ]) {
    c.beginPath()
    c.moveTo(x, z)
    c.lineTo(x + w, z)
    c.stroke()
  }
  c.lineWidth = 0.85
  c.beginPath()
  for (let i = 0; i <= 100; i++) {
    const a = (i * 2 * pi) / 100
    c.lineTo(2 + 5.7 * Math.sin(a), -8.5 + 2.45 * Math.sin(2 * a))
  }
  c.stroke()
  text(c, '−', -1.35, -8.6, 2.8)
  text(c, '+', 5.45, -8.6, 2.7)
  text(c, 'ARDUINO', 2, -4.1, 1.95)
  c.lineWidth = 0.3
  c.beginPath()
  c.roundRect(10.7, -11.5, 12.5, 5.7, 2.8)
  c.stroke()
  text(c, 'UNO', 17, -8.5, 3.75)
  text(c, 'R3', 17, -3.5, 2.1)
  text(c, 'ON', 26, -12, 1.1)
  text(c, 'L', -8.3, -11.6, 1.2)
  text(c, 'TX', -8.5, -8.9, 1.1)
  text(c, 'RX', -8.5, -6.5, 1.1)
  text(c, 'RESET', -26, -17, 1.15)
  for (const [x, z] of [
    [-20, 23],
    [-18, -23],
    [31, -18],
    [31, 17],
  ]) {
    c.fillStyle = '#dfb767'
    c.beginPath()
    c.arc(x, z, 1.8, 0, 2 * pi)
    c.fill()
    c.fillStyle = '#28323b'
    c.beginPath()
    c.arc(x, z, 1.48, 0, 2 * pi)
    c.fill()
  }
}
export function uno() {
  const g = group()
  box(g, blue, 0, 2.5, 0, 68.6, 1.6, 53.4, 0.72)
  box(g, mat('#baa274', 0.48), 0, 1.89, 0, 68.55, 0.17, 53.25, 0.08)
  print(g, 0, 3.32, 0, 68, 53, pcb, 32)
  for (const [x, z] of [
    [-20, 23],
    [-18, -23],
    [31, -18],
    [31, 17],
  ]) {
    cyl(g, black, x, 0.9, z, 2.25, 1.8)
    cyl(g, gold, x, 3.36, z, 1.95, 0.1)
    cyl(g, voidMat, x, 3.43, z, 1.51, 0.1)
  }
  for (const list of headers) {
    const [x, , z] = sockets[list[0]],
      w = list.length * 2.54
    box(g, black, x + w / 2 - 1.27, 6.98, z, w, 7.4, 2.56, 0.13)
    for (const pin of list) {
      const [a] = sockets[pin]
      box(g, voidMat, a, 10.68, z, 1.85, 0.08, 1.85)
      for (const s of [-1, 1]) {
        box(g, chip, a + s * 1.09, 11.08, z, 0.36, 0.94, 2.54)
        box(g, chip, a, 11.08, z + s * 1.09, 1.82, 0.94, 0.36)
      }
    }
  }
  // USB-B shell, insulator, plug opening and seams.
  box(g, silver, -31, 9.1, -7, 16, 11.5, 12.2, 0.52)
  for (const dz of [-4.4, 4.4]) {
    box(g, tin, -32, 14.884, -7 + dz, 11, 0.09, 0.135, 0.04)
    box(g, chip, -25.4, 14.896, -7 + dz, 1.25, 0.1, 1.53, 0.04)
    box(g, tin, -25.6, 14.964, -7 + dz, 0.85, 0.08, 1.28, 0.04)
  }
  box(g, tin, -38.8, 14.74, -7, 0.53, 0.44, 11.4, 0.19)
  box(g, voidMat, -39.02, 9.1, -7, 0.12, 9.9, 10.35, 0.05)
  box(g, white, -39.12, 9.2, -7, 0.25, 4.7, 6.1, 0.12)
  for (const s of [-1, 1]) {
    box(g, silver, -37.6, 9.1, -7 + s * 5.9, 3.4, 10.8, 0.51, 0.2)
    box(g, tin, -30, 9, -7 + s * 6.12, 2.8, 3, 0.21, 0.1)
    box(g, tin, -37, 14.9, -7 + s * 3, 2.8, 0.09, 1.15)
  }
  box(g, black, -28.3, 8.2, 16, 13.6, 9.8, 9.4, 0.45)
  cyl(g, black, -31, 9.1, 16, 5.4, 10, 'x')
  cyl(g, chip, -36, 9.1, 16, 4.7, 0.45, 'x')
  cyl(g, voidMat, -36.25, 9.1, 16, 3.65, 0.2, 'x')
  cyl(g, silver, -36.4, 9.1, 16, 0.98, 0.32, 'x')
  for (const z of [10.8, 21.2]) box(g, tin, -28, 3.8, z, 3.5, 0.9, 2.3, 0.35)
  box(g, tin, -26, 4.9, -21, 6, 3.2, 6, 0.35)
  cyl(g, red, -26, 7, -21, 1.55, 1.1)
  for (const x of [-17.9, -11.65]) {
    cyl(g, black, x, 3.9, 18, 2.91, 1.2)
    cyl(g, tin, x, 7.25, 18, 2.75, 6.15)
    cyl(g, silver, x, 10.25, 18, 2.8, 0.34)
    print(g, x, 10.44, 18, 5.2, 5.2, (c) => {
      text(c, '47', 0, -0.72, 1.22, '#242426')
      text(c, '25 V', 0, 0.69, 1.04, '#242426')
    })
  }
  box(g, voidMat, 9, 5.25, 8, 36.2, 3.8, 10.4, 0.48)
  box(g, chip, 9, 8.24, 8, 35.4, 3.25, 7.5, 0.43)
  for (let i = 0; i < 14; i++)
    for (const s of [-1, 1]) {
      const x = 9 + (i - 6.5) * 2.54
      box(g, tin, x, 7, 8 + s * 4.13, 1.3, 2.38, 0.55, 0.22)
      box(g, tin, x, 8, 8 + s * 3.82, 1.3, 0.51, 0.97, 0.16)
    }
  print(g, 9, 9.88, 8, 34.8, 7.1, (c) => {
    text(c, 'ATMEGA328P-PU', 0, -0.89, 1.48, '#c6bfc0', 0, 400)
    text(c, '1547  3F', 0, 0.97, 1.18, '#a8a5a5', 0, 400)
    for (const x of [-14, 14]) {
      c.fillStyle = '#171719'
      c.beginPath()
      c.arc(x, 0, 1.14, 0, 2 * pi)
      c.fill()
    }
  })
  box(g, chip, -15.6, 4.67, -6, 5.5, 2.5, 5.5, 0.26)
  for (let j = -3; j <= 3; j++)
    for (const s of [-1, 1]) {
      box(g, tin, -15.6 + j * 0.68, 4, -6 + s * 3, 0.38, 1, 1.1)
      box(g, tin, -15.6 + s * 3, 4, -6 + j * 0.68, 1.1, 1, 0.38)
    }
  box(g, black, -15, 3.72, 2, 10, 0.8, 4.4, 0.4)
  box(g, silver, -15, 5.1, 2, 9.4, 2.5, 3.8, 1.2)
  print(g, -15, 6.37, 2, 8, 2.7, (c) => text(c, '16.000', 0, 0, 1.25, '#655f55', 0, 400))
  box(g, black, 30, 4.65, -7, 5.15, 2.7, 7.68, 0.17)
  for (const x of [28.73, 31.27])
    for (const z of [-9.54, -7, -4.46]) box(g, gold, x, 8.6, z, 0.68, 6.5, 0.68, 0.14)
  for (const [x, z] of [
    [-13, 10],
    [-23, 3],
    [-15, -15],
  ]) {
    for (let i = -1; i <= 1; i++) box(g, silver, x - 2, 3.72, z + i * 1.48, 1.9, 0.6, 0.86)
    box(g, tin, x + 2, 3.75, z, 2, 0.64, 3.1)
    box(g, chip, x, 4.52, z, 3.2, 2.1, 4.3, 0.19)
  }
  const amber = mat('#ffb225')
  amber.emissive.set('#ff8200')
  amber.emissiveIntensity = 1
  for (const [x, z] of [
    [-6, -11.65],
    [-6, -8.9],
    [-6, -6.5],
    [26, -9.8],
    [-20, -17],
    [-20, -14],
    [-20, -11],
    [-20, -5],
    [-20, -2],
    [-30, 3],
    [-30, 6],
    [-7, -2],
    [-11, -1],
    [-12, -11],
    [-11, -18],
    [-5, -18],
    [25, -2],
    [29, 1],
    [30, 4],
    [31, 8],
    [-20, 8],
    [-21, 12],
    [-6, 15],
    [9, -2],
  ]) {
    box(g, tin, x, 3.7, z, 2.35, 0.67, 1.17, 0.14)
    box(g, x === 26 ? amber : matCeramic, x, 3.92, z, 1.48, 0.81, 1.12, 0.1)
  }
  return batch(g)
}
const matCeramic = mat('#ab8152', 0.15)
export function breadboard() {
  const g = group(),
    plastic = mat('#f4ede5', 0, 0.53)
  finish(plastic, 14)
  box(g, plastic, 2e-3, 3, 0, 46.5, 6, 35, 0.83)
  box(g, mat('#bcb2a5'), 0, 5.9, 0, 45.85, 0.23, 1.3)
  for (const s of [-1, 1]) box(g, plastic, 0, 6.33, 8.99 * s, 46.5, 2.1, 16.9, 0.55)
  // Recessed sockets with bevel shading baked into the printed surface.
  print(g, 0, 7.405, 0, 46.4, 34.8, (c) => {
    for (const [x, , z] of Object.values(holes)) {
      const gradient = c.createLinearGradient(x - 0.6, z - 1, x + 0.65, z + 0.92)
      gradient.addColorStop(0, '#998b7c')
      gradient.addColorStop(0.55, '#cebfaf')
      gradient.addColorStop(1, '#fffcf8')
      c.fillStyle = gradient
      c.fillRect(x - 0.95, z - 0.95, 1.9, 1.9)
      c.fillStyle = '#63594e'
      c.fillRect(x - 0.63, z - 0.63, 1.26, 1.26)
      c.fillStyle = '#302b25'
      c.fillRect(x - 0.56, z - 0.56, 1.12, 1)
    }
    for (const i of [1, 5, 10, 15, 17])
      for (const s of [-1, 1]) text(c, String(i), (i - 9) * 2.54, s * 15.91, 1.44, '#342c25')
    for (const k of 'abcdefghij')
      for (const s of [-1, 1]) text(c, k.toUpperCase(), s * 22.13, holes[k + '1'][2], 1.12, '#514a43')
  })
  return batch(g)
}
// The ghost preview and final 3D mesh share a centerline.
export function wireCurve(
  a: T.Vector3,
  b: T.Vector3,
  pick: string,
  route?: [number, number],
  module = false,
) {
  const delta = b.clone().sub(a)
  const height =
    Math.max(a.y, b.y) +
    (module ? Math.min(17, 4 + delta.length() * 0.24) : Math.min(29, 6 + delta.length() * 0.37))
  const bend = (t: number, y: number) => {
    const [x, z] = wireOffset(pick, delta.length(), t, route)
    return new T.Vector3(a.x + delta.x * t + x, y, a.z + delta.z * t + z)
  }
  return new T.CatmullRomCurve3([
    a,
    bend(0, a.y + 4),
    bend(0.09, height - 3),
    bend(0.33, height),
    bend(0.64, height - 0.5),
    bend(0.9, height - 4),
    bend(1, b.y + 4),
    b,
  ])
}
export function partModel(
  p: Part,
  layout: Layout,
  target?: Target,
  deviceEnd?: T.Vector3,
  extra?: Record<string, Point>,
) {
  const g = group()
  const a = new T.Vector3(...endpoint(p.a, layout, target, extra)),
    b = deviceEnd ?? new T.Vector3(...endpoint(p.b, layout, target, extra))
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
  function tube(path: T.Vector3[], r: number, m: T.Material) {
    mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(path), 48, r, 12, false), m, 0, 0, 0)
  }
  const middle = a.clone().lerp(b, 0.5),
    delta = b.clone().sub(a)
  if (p.kind === 'wire') {
    const sleeve = mat(p.color, 0.04, 0.32)
    sleeve.userData.dynamic = true
    g.userData.sleeve = sleeve
    const curve = wireCurve(a, b, p.a, p.bend, !!deviceEnd)
    g.userData.path = curve.getPoints(48)
    g.userData.wire = p
    mesh(g, new T.TubeGeometry(curve, 48, 0.69, 12, false), sleeve, 0, 0, 0)
    for (const q of [a, b]) cyl(g, black, q.x, q.y + 1.63, q.z, 0.94, 3.4)
  } else if (p.kind === 'resistor') {
    const len = Math.min(7, delta.length() * 0.67)
    const unit = delta.clone().normalize()
    for (const [q, s] of [
      [a, -1],
      [b, 1],
    ] as const) {
      const t = middle.clone().addScaledVector(unit, s * len * 0.45)
      t.y += 4
      const u = q.clone().lerp(t, 0.34)
      u.y = t.y - 0.3
      tube([q, q.clone().add(v(0, 2.65, 0)), u, t], 0.27, silver)
    }
    const body = group()
    body.position.copy(middle)
    body.position.y += 4
    body.rotation.y = -Math.atan2(delta.z, delta.x)
    const tan = mat('#dbb584', 0.02, 0.42)
    tan.userData.dynamic = true
    cyl(body, tan, 0, 0, 0, 1.24, len, 'x')
    for (const s of [-1, 1]) cyl(body, tan, s * len * 0.4, 0, 0, 1.32, len * 0.16, 'x')
    const colors = [
      '#191616',
      '#682d16',
      '#b02519',
      '#ed6b11',
      '#f2cd20',
      '#288043',
      '#255fd4',
      '#782e90',
      '#888',
      '#fff',
    ]
    const exponent = Math.floor(Math.log10(p.ohms)) - 1,
      digits = Math.round(p.ohms / 10 ** exponent)
    ;[colors[Math.floor(digits / 10)], colors[digits % 10], colors[exponent], '#b79442'].forEach(
      (color, i) => {
        const band = mat(color)
        band.userData.dynamic = true
        cyl(body, band, len * [-0.32, -0.13, 0.06, 0.33][i], 0, 0, 1.34, 0.58, 'x')
      },
    )
    g.add(body)
  } else {
    const { x, y, z } = middle
    for (const q of [a, b]) cyl(g, silver, q.x, q.y + 2.7, q.z, 0.3, 5.4)
    const lens = mat(p.color, 0.18, 0.18)
    lens.userData.dynamic = true
    lens.color.multiplyScalar(0.52)
    lens.emissive.set(p.color)
    lens.emissiveIntensity = 0
    g.userData.lens = lens
    cyl(g, lens, x, y + 5, z, 2.86, 0.9)
    cyl(g, lens, x, y + 7, z, 2.49, 3.9)
    mesh(g, new T.SphereGeometry(2.49, 32, 20, 0, pi * 2, 0, pi / 2), lens, x, y + 8.94, z)
    const light = new T.PointLight(p.color, 0, 23, 2)
    light.position.set(x, y + 7, z)
    g.add(light)
    g.userData.light = light
    const glow = new T.Sprite(
      new T.SpriteMaterial({
        map: texture(
          2,
          2,
          (c) => {
            const r = c.createRadialGradient(0, 0, 0, 0, 0, 1)
            r.addColorStop(0, 'white')
            r.addColorStop(0.21, '#fffc')
            r.addColorStop(0.48, p.color + '65')
            r.addColorStop(1, p.color + '00')
            c.fillStyle = r
            c.fillRect(-1, -1, 2, 2)
          },
          64,
        ),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: T.AdditiveBlending,
      }),
    )
    glow.position.set(x, y + 9, z)
    glow.scale.setScalar(14)
    glow.material.opacity = 0
    glow.renderOrder = 10
    g.add(glow)
    g.userData.glow = glow
  }
  return g
}
export function contact(w: number, d: number) {
  const m = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: texture(
      w + 26,
      d + 26,
      (c) => {
        for (const [blur, offset, alpha] of [
          [4, 1, 0.44],
          [1.1, 0.3, 0.4],
          [7, 3, 0.22],
        ]) {
          c.save()
          c.shadowColor = 'rgba(35,23,14,' + alpha + ')'
          c.shadowBlur = blur * 8
          c.shadowOffsetY = offset * 8
          c.fillStyle = '#362e24'
          c.beginPath()
          c.roundRect(-w / 2 + 0.3, -d / 2 + 0.3, w - 0.6, d - 0.6, 1.4)
          c.fill()
          c.restore()
        }
      },
      8,
    ),
  })
  const plane = new T.Mesh(new T.PlaneGeometry(w + 26, d + 26), m)
  plane.rotation.x = -pi / 2
  plane.position.y = 0.02
  plane.renderOrder = -2
  return plane
}

const navy = mat('#005294', 0.1),
  solder = mat('#c4ad64', 0.54),
  royal = mat('#175ab2', 0.08, 0.28),
  cream = mat('#f4efe2', 0, 0.34)
function screw(g: T.Group, x: number, y: number, z: number, r = 1) {
  cyl(g, tin, x, y, z, r, 0.42)
  box(g, black, x, y + 0.22, z, r * 1.4, 0.08, 0.25)
}
export function devkit() {
  const g = group()
  box(g, black, 0, 2, 0, 55.1, 1.8, 28.1, 0.65)
  for (const x of [-24, 24])
    for (const z of [-9.5, 9.5]) {
      cyl(g, gold, x, 3, z, 1.5, 0.26)
      cyl(g, voidMat, x, 3.16, z, 1.14, 0.15)
      cyl(g, black, x, 0.62, z, 1.4, 1.24)
    }
  espRows.forEach((row, i) =>
    row.forEach((_, j) => {
      const x = (j - 9) * 2.54,
        z = i ? 12.7 : -12.7
      box(g, chip, x, 3.6, z, 2.48, 1.35, 2.45, 0.12)
      cyl(g, tin, x, 4.3, z, 0.75, 0.2)
      box(g, gold, x, 4.85, z, 0.63, 1.2, 0.63, 0.05)
    }),
  )
  print(g, 0, 2.94, 0, 54, 27, (c) => {
    espRows.forEach((row, i) =>
      row.forEach((name, j) => {
        const pin = name.replace(/^IO/, '').replace(/GND./, 'GND')
        text(c, pin, (j - 9) * 2.54, i ? 10.25 : -10.25, 1.08, '#f8f7ef', -pi / 2)
      }),
    )
    text(c, 'BOOT', -17, 6.7, 1.05)
    text(c, 'EN', -17, -6.7, 1.05)
    text(c, 'ESP32-DevKitC', -6.7, -7.9, 1.24)
  })
  box(g, chip, 14.15, 3.55, 0, 25.5, 1.18, 17.35, 0.25)
  for (const sign of [-1, 1])
    for (let i = 0; i < 14; i++) {
      box(g, tin, 2.1 + i * 1.34, 3.54, sign * 8.73, 0.77, 1, 1.46, 0.13)
    }
  box(g, tin, 11.2, 5.2, 0, 18.9, 2.88, 16.4, 0.65)
  print(g, 11.2, 6.66, 0, 18.3, 16, (c) => {
    text(c, 'ESP32-WROOM-32', 0, -2, 1.65, '#514f4c')
    text(c, 'Wi-Fi  +  Bluetooth', 0, 0.12, 1.05, '#58554e')
    text(c, 'ESPRESSIF', 0, -5.55, 1.4, '#524e47')
    text(c, 'CE   FCC', 0, 4.4, 2.15, '#565350')
    c.strokeStyle = '#716d63'
    c.lineWidth = 0.1
    c.strokeRect(-8.4, -7.3, 16.8, 14.6)
  })
  print(g, 24, 4.18, 0, 6, 17, (c) => {
    c.strokeStyle = '#cea649'
    c.lineWidth = 0.52
    c.beginPath()
    c.moveTo(-2.6, -7.1)
    for (let i = 0; i < 6; i++) {
      const x = i % 2 ? -2 : 2
      c.lineTo(x, -7 + i * 2.45)
      c.lineTo(x, -4.55 + i * 2.45)
    }
    c.stroke()
  })
  box(g, silver, -26, 4.75, 0, 6.55, 3.67, 8.25, 0.55)
  box(g, voidMat, -29.31, 4.7, 0, 0.21, 2.45, 6.8, 0.1)
  box(g, chip, -29.47, 4.69, 0, 0.16, 0.74, 5.5)
  for (const sign of [-1, 1]) {
    box(g, tin, -22, 4.28, sign * 6.85, 4.45, 2.52, 3.5, 0.23)
    cyl(g, black, -22, 5.9, sign * 6.85, 1.35, 1.43)
    for (let i = 0; i < 7; i++) box(g, silver, -14 + i * 0.68, 3.45, sign * 3.14, 0.39, 0.7, 1.23)
  }
  box(g, chip, -12, 4.12, 0, 5.95, 2.24, 5.95, 0.23)
  print(g, -12, 5.26, 0, 5.8, 5.8, (c) => text(c, 'CP2102', 0, 0, 0.92, '#ddd'))
  for (let i = 0; i < 12; i++) {
    const x = -7 + (i % 4) * 2.18,
      z = -4.3 + Math.floor(i / 4) * 4.3
    box(g, tin, x, 3.44, z, 1.18, 0.72, 2.36, 0.12)
    box(g, i % 3 ? chip : solder, x, 3.69, z, 1.04, 0.7, 1.55, 0.09)
  }
  const power = mat('#f5190e')
  power.emissive.set('#ff2000')
  box(g, power, -17, 3.69, -2.4, 1.8, 1.02, 1.06, 0.17)
  return batch(g)
}
export function moduleModel(d: Device) {
  const g = group(),
    m = d.model
  const pivot = group()
  let span = 25,
    depth = 20,
    connectorZ = -8,
    y = 5
  if (isLogic(m)) {
    // 0.3 inch DIP-14, with pin 1 at the lower left in top view.
    const lead = (pin: number) =>
      new T.Vector3(((pin <= 7 ? pin : 15 - pin) - 4) * 2.54, 2.3, (pin <= 7 ? 1 : -1) * 3.81)
    box(g, chip, 0, 2.7, 0, 19.2, 3.4, 6.45, 0.48)
    for (let i = 1; i <= 14; i++) {
      const { x, z } = lead(i)
      box(g, tin, x, 1.13, z, 0.52, 2.26, 0.26, 0.07)
      box(g, tin, x, 2.2, z * 0.9, 1.16, 0.25, 1.08, 0.08)
    }
    cyl(g, voidMat, -7.65, 4.42, 1.79, 0.53, 0.05)
    print(g, 0, 4.43, 0, 18, 5, (c) => {
      text(c, m, 0, -0.48, 1.83, '#d4d2ce')
      text(c, 'DIP    •    14', 0, 1.42, 0.77, '#aaa9a6')
    })
    g.add(contact(19.2, 8))
    g.userData.ends = d.pins.map((_, i) => lead(packagePin(i)))
    return batch(g)
  }
  if (isBasic(m) || m === 'NTC 10K 3950' || m === 'Analog sensor') {
    const large = m === 'Joystick'
    span = large ? 28 : m === 'Limit switch' ? 25 : 18
    depth = large ? 32 : 23
    connectorZ = -depth / 2 + 1.65
    box(g, large ? black : navy, 0, 1.5, 0, span, 1.75, depth, 0.53)
    for (const x of [-1, 1])
      for (const z of [-1, 1]) screw(g, x * (span / 2 - 1.75), 2.53, z * (depth / 2 - 1.75), 0.86)
    const caption = (
      {
        'NTC 10K 3950': '10K   β3950',
        'Analog sensor': 'V+    SIG    GND',
        'Emergency stop NC': 'NC    STOP',
        'Reed switch': 'REED   NO',
        'Rocker switch SPST': 'SPST',
        'Toggle switch SPST': 'SPST',
        Potentiometer: '10K  POT',
        Joystick: 'VRX   VRY   SW',
        Pushbutton: 'KEY',
        'Limit switch': 'COM   NO',
        'IR line sensor': 'IR   TRACK',
        Photoresistor: 'LDR',
        'RGB LED': 'R   G   B',
      } as Record<string, string>
    )[m]
    print(g, 0, 2.43, -depth / 2 + 4.45, span - 4, 2.6, (c) => text(c, caption, 0, 0, 1.24))
    if (m === 'NTC 10K 3950') {
      for (const x of [-1.27, 1.27]) cyl(g, tin, x, 5.6, 0, 0.24, 6.4)
      cyl(g, mat('#25498b'), 0, 9.3, 0, 3.5, 2.1, 'z')
      cyl(g, cream, 0, 3.75, 6.2, 1.1, 7.8, 'x')
      for (const x of [-2.5, -1.3, 0, 2.3])
        cyl(g, x === 0 ? mat('#ee7314') : x === 2.3 ? gold : chip, x, 3.75, 6.2, 1.12, 0.54, 'x')
    } else if (m === 'Analog sensor') {
      box(g, royal, 0, 4.5, 1.5, 10, 4.3, 10, 0.6)
      screw(g, 0, 6.85, 1.5, 3.2)
      for (const x of [-2.54, 0, 2.54]) cyl(g, gold, x, 4, 8, 0.42, 3)
    } else if (m === 'Reed switch') {
      cyl(g, tin, 0, 4.5, 1, 0.34, 15.5, 'x')
      cyl(g, mat('#76ae94', 0.32, 0.17), 0, 4.5, 1, 1.25, 11, 'x')
      for (const x of [-6, 6]) cyl(g, silver, x, 4.5, 1, 1.14, 1, 'x')
      box(pivot, chip, 0, 4.3, 0, 9, 3.5, 2.7, 0.25)
      box(pivot, red, -2.25, 6.1, 0, 4.5, 0.2, 2.7)
      box(pivot, royal, 2.25, 6.1, 0, 4.5, 0.2, 2.7)
    } else if (m === 'Emergency stop NC') {
      cyl(g, mat('#ffcd19'), 0, 3.8, 1.7, 7.8, 2.7)
      cyl(g, chip, 0, 6, 1.7, 4.6, 2.4)
      cyl(pivot, red, 0, 9, 1.7, 4, 5.6)
      cyl(pivot, red, 0, 12, 1.7, 7.25, 3.3)
      cyl(pivot, mat('#ec3733'), 0, 13.75, 1.7, 6.7, 0.3)
    } else if (m === 'Toggle switch SPST') {
      box(g, royal, 0, 5, 1, 11, 5.4, 9, 0.45)
      cyl(g, silver, 0, 8.6, 1, 4.1, 2)
      pivot.position.set(0, 9.5, 1)
      cyl(pivot, silver, 0, 4, 0, 1.24, 8)
      cyl(pivot, red, 0, 8, 0, 1.8, 5)
    } else if (m === 'Rocker switch SPST') {
      box(g, chip, 0, 5, 1.6, 11.5, 5.5, 14, 0.74)
      pivot.position.set(0, 8.6, 1.6)
      box(pivot, red, 0, 0, 0, 9.5, 3.1, 12.6, 0.8)
      print(pivot, 0, 1.6, 0, 8, 12, (c) => {
        text(c, 'I', 0, -3, 3)
        text(c, 'O', 0, 3, 3)
      })
    } else if (m === 'Potentiometer') {
      cyl(g, tin, 0, 5, 1.5, 7, 5)
      cyl(g, silver, 0, 8.4, 1.5, 4.8, 2.1)
      pivot.position.set(0, 13.3, 1.5)
      cyl(pivot, black, 0, 0, 0, 5.15, 7.9)
      for (let i = 0; i < 24; i++) {
        const a = (i * pi) / 12
        cyl(pivot, chip, Math.sin(a) * 5, 0, Math.cos(a) * 5, 0.32, 7.26)
      }
      cyl(pivot, royal, 0, 3.98, 0, 4.48, 0.24)
      box(pivot, cream, 0, 4.15, -2.5, 0.77, 0.16, 3.55)
    } else if (m === 'Joystick') {
      box(g, tin, 0, 6, 1, 19, 6.8, 19, 1.2)
      box(g, royal, 10.2, 6.44, 1, 4.1, 8.1, 11, 0.75)
      box(g, royal, 0, 6.44, 11.2, 11, 8.1, 4.1, 0.75)
      cyl(g, black, 0, 9.5, 1, 7.8, 1.65)
      pivot.position.set(0, 10, 1)
      cyl(pivot, silver, 0, 4, 0, 2.8, 8)
      cyl(pivot, black, 0, 9, 0, 6.4, 6)
      cyl(pivot, chip, 0, 12.1, 0, 9.2, 3.4)
      mesh(pivot, new T.TorusGeometry(8.3, 1.07, 12, 40), black, 0, 13.83, 0).rotation.x = pi / 2
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++)
          if (i * i + j * j < 13) cyl(pivot, black, i * 1.84, 13.88, j * 1.84, 0.42, 0.32)
    } else if (m === 'Pushbutton') {
      box(g, black, 0, 4.6, 1.1, 12.4, 4.4, 12.4, 0.53)
      box(g, tin, 0, 6.9, 1.1, 11.8, 0.52, 11.8, 0.26)
      for (const x of [-4.6, 4.6]) for (const z of [-3.5, 5.7]) cyl(g, chip, x, 7.23, z, 0.65, 0.4)
      cyl(pivot, black, 0, 7.8, 1.1, 3.6, 2.5)
      cyl(pivot, red, 0, 10.05, 1.1, 5.1, 3.15)
      cyl(pivot, mat('#ec3733'), 0, 11.64, 1.1, 4.56, 0.1)
    } else if (m === 'Limit switch') {
      box(g, black, 0, 5.7, 1.2, 19, 6.6, 9.7, 0.64)
      for (const x of [-6, 6]) screw(g, x, 9.03, 3.1, 1)
      box(g, red, 5, 9.66, -1, 3, 1.8, 2, 0.19)
      pivot.position.set(-8, 9.2, -1)
      box(pivot, silver, 10, 0.8, 0, 21, 0.6, 3.55, 0.26)
      cyl(pivot, black, 20, 1, 0, 2.63, 3.88, 'z')
      cyl(pivot, tin, 20, 1, 0, 1, 4.12, 'z')
    } else if (m === 'Photoresistor') {
      cyl(g, cream, 0, 5, 2, 5.84, 4.2)
      cyl(g, mat('#cf7436'), 0, 7.2, 2, 5.5, 0.32)
      print(g, 0, 7.39, 2, 11, 11, (c) => {
        c.strokeStyle = '#ffe0a2'
        c.lineWidth = 0.65
        c.lineJoin = 'round'
        c.beginPath()
        c.moveTo(-5.3, 0)
        for (let i = -3; i <= 3; i++) {
          const h = Math.sqrt(19 - i * i * 1.62)
          c.lineTo(i * 1.32, h * (i % 2 ? 1 : -1))
          c.lineTo(i * 1.32, h * (i % 2 ? -1 : 1))
        }
        c.lineTo(5.3, 0)
        c.stroke()
      })
    } else if (m === 'IR line sensor') {
      box(g, chip, 0, 4.85, 4, 13, 5, 7.3, 0.73)
      for (const x of [-3.2, 3.2])
        mesh(g, new T.SphereGeometry(2.65, 24, 12), x < 0 ? mat('#3d2191', 0.3, 0.25) : voidMat, x, 7, 4)
      box(g, royal, 4, 4.2, -3.25, 5, 3.8, 5, 0.36)
      screw(g, 4, 6.21, -3.25, 1.6)
      box(g, black, -3.2, 3.1, -3.5, 5.3, 1.6, 3.2, 0.25)
    } else {
      const lens = mat('#cacac5', 0.09, 0.23)
      lens.userData.dynamic = true
      g.userData.rgb = lens
      for (const x of [-3, -1, 1, 3]) cyl(g, tin, x, 5, 1, 0.29, 5.5)
      cyl(g, lens, 0, 9, 1, 4.8, 5.6)
      cyl(g, lens, 0, 6.7, 1, 5.43, 1.05)
      mesh(g, new T.SphereGeometry(4.8, 32, 16, 0, 2 * pi, 0, pi / 2), lens, 0, 11.79, 1)
    }
  } else if (m === 'HC-SR04') {
    span = 45
    depth = 20
    connectorZ = -9
    box(g, navy, 0, 1.6, 0, 45, 1.75, 20, 0.47)
    for (const x of [-12.6, 12.6]) {
      cyl(g, black, x, 3, 0.8, 8.12, 1.6)
      cyl(g, silver, x, 9.1, 0.8, 8.07, 11.2)
      cyl(g, tin, x, 14.6, 0.8, 8.14, 0.63)
      cyl(g, black, x, 14.94, 0.8, 7.05, 0.18)
      cyl(g, chip, x, 15.04, 0.8, 6.62, 0.12)
      print(g, x, 15.12, 0.8, 13.4, 13.4, (c) => {
        c.fillStyle = '#777670'
        for (let i = -9; i <= 9; i++)
          for (let j = -9; j <= 9; j++)
            if (i * i + j * j <= 81) {
              c.beginPath()
              c.arc(i * 0.68, j * 0.68, 0.21, 0, pi * 2)
              c.fill()
            }
      })
      for (const z of [-8, 8]) screw(g, Math.sign(x) * 20.7, 2.6, z, 0.93)
    }
    box(g, tin, 0, 4, 3, 3.65, 2.5, 9, 1.2)
    print(g, 0, 2.55, 0, 10, 15, (c) => {
      text(c, 'HC-SR04', 0, -4.9, 1.52)
      text(c, 'T   R', 0, -2, 1.3)
    })
  } else if (isMQ(m)) {
    depth = 32
    span = 22
    connectorZ = -14
    box(g, navy, 0, 1.52, 0, 22, 1.7, 32, 0.42)
    cyl(g, black, 0, 3.6, 4, 9.54, 3.2)
    cyl(g, silver, 0, 10.35, 4, 9.02, 11.8)
    cyl(g, tin, 0, 16.2, 4, 9.13, 0.92)
    cyl(g, chip, 0, 16.69, 4, 8.2, 0.1)
    print(g, 0, 16.77, 4, 16.6, 16.6, (c) => {
      c.beginPath()
      c.arc(0, 0, 8.1, 0, pi * 2)
      c.clip()
      c.fillStyle = '#ada99f'
      for (let i = -8; i < 8; i += 0.46) {
        c.fillRect(i, -9, 0.16, 18)
        c.fillRect(-9, i, 18, 0.16)
      }
    })
    box(g, royal, 6.35, 4.5, -9.21, 5.7, 4.3, 5.9, 0.25)
    screw(g, 6.35, 6.81, -9.2, 1.84)
    print(g, -4.4, 2.49, -8.7, 11, 6, (c) => text(c, m, 0, 0, 2.1))
  } else if (isDHT(m)) {
    span = 19
    depth = 26
    connectorZ = -11
    const housing = m === 'DHT11' ? royal : cream
    box(g, navy, 0, 1.51, 0, 18, 1.55, 26, 0.37)
    box(g, housing, 0, 6.43, 2.3, 15.1, 8.36, 19.2, 0.65)
    for (let r = 0; r < 7; r++)
      for (let k = 0; k < 3; k++)
        box(g, black, (k - 1) * 4.34, 10.62, -4.6 + r * 1.78, 3.5, 0.08, 0.99, 0.038)
    print(g, 0, 10.65, 9.44, 13.5, 3.6, (c) => text(c, m, 0, 0, 1.86, m === 'DHT11' ? 'white' : '#4b4b4b'))
  } else if (m === 'LM35') {
    span = 12
    depth = 18
    connectorZ = -7
    box(g, navy, 0, 1.3, 0, 12, 1.6, 18, 0.34)
    for (const x of [-2, 0, 2]) cyl(g, tin, x, 5, 0, 0.26, 6.4)
    box(g, chip, 0, 9, 0, 6, 5.2, 4.6, 1)
    print(g, 0, 11.67, 0, 5.6, 3, (c) => text(c, 'LM35', 0, 0, 1.27))
  } else if (m === 'SG90') {
    span = 22
    depth = 12
    y = 6
    connectorZ = -6
    box(g, royal, 0, 10.4, 0, 23, 20.5, 12.9, 0.85)
    box(g, royal, 0, 15, 0, 32, 2.6, 12.8, 0.55)
    for (const x of [-13.8, 13.8]) cyl(g, black, x, 16.36, 0, 1.3, 0.16)
    cyl(g, royal, -5, 21.8, 0, 6.04, 3.8)
    cyl(g, cream, -5, 24, 0, 2.7, 2)
    print(g, 6.4, 20.74, 0, 9, 8.5, (c) => text(c, 'SG90', 0, 0, 2))
    pivot.position.set(-5, 25.1, 0)
    box(pivot, cream, 5, 0, 0, 20, 1.56, 3.64, 0.72)
    for (let i = 1; i <= 5; i++) cyl(pivot, chip, i * 2.52, 0.83, 0, 0.55, 0.13)
    screw(pivot, 0, 0.86, 0, 1.3)
  } else if (m === '28BYJ-48') {
    span = 22
    depth = 22
    connectorZ = -16
    cyl(g, tin, 0, 9, 0, 14, 18)
    box(g, tin, 0, 16, 0, 36, 1.65, 6, 0.63)
    for (const x of [-16.4, 16.4]) screw(g, x, 17, 0)
    box(g, royal, 0, 8, -13, 14.6, 12, 7, 0.45)
    cyl(g, black, 0, 18.7, 6, 5.4, 1.5)
    pivot.position.set(0, 22, 6)
    cyl(pivot, gold, 0, 0, 0, 2.5, 7)
    box(pivot, red, 1, 3.56, 0, 2.5, 0.17, 0.94)
    print(g, 0, 18.1, -4.4, 21, 6, (c) => text(c, '28BYJ-48', 0, 0, 2.42, '#333'))
  } else {
    span = 34
    depth = 17
    connectorZ = -10
    y = 6
    cyl(g, tin, -4, 10, 0, 9.9, 25, 'x')
    cyl(g, black, -16.2, 10, 0, 9.85, 3, 'x')
    box(g, mat('#ecab0d'), 12, 10, 0, 13, 19.8, 21, 1.2)
    cyl(g, silver, 12, 21, 0, 3.5, 4)
    pivot.position.set(12, 24, 0)
    cyl(pivot, black, 0, 0, 0, 8, 3)
    box(pivot, cream, 3.8, 1.6, 0, 7, 0.25, 1.6)
    for (const z of [-4.6, 4.6]) box(g, gold, -19.4, 10, z, 5.3, 0.58, 2.2)
  }
  const n = signalNames(m).length
  const ends = d.pins.map((_, i) => {
    const x = (i - (n - 1) / 2) * 2.54
    box(g, black, x, y - 1, connectorZ, 2.51, 3.5, 2.55, 0.11)
    cyl(g, gold, x, y + 0.92, connectorZ, 0.54, 1.37)
    return new T.Vector3(x, y + 1.4, connectorZ)
  })
  g.add(contact(span, depth))
  batch(g)
  if (pivot.children.length) {
    if (m === 'SG90') pivot.rotation.y = pi / 2
    g.add(pivot)
    if (isBasic(m)) g.userData.control = pivot
    else g.userData.pivot = pivot
  }
  g.userData.ends = ends
  return g
}
export const signalColors = [
  '#eb990e',
  '#18a291',
  '#ad47be',
  '#488ded',
  '#cd3b68',
  '#85952d',
  '#d57136',
  '#277889',
  '#765dd5',
  '#b18f36',
  '#2d9554',
  '#536aa8',
]
export function signalCable(d: Device, index: number, layout: Layout, t: Target, end: T.Vector3) {
  const color = signalColors[index]
  return partModel(
    {
      kind: 'wire',
      id: d.id,
      a: gpio(d.pins[index], t),
      b: '',
      color,
      ohms: 0,
      bend: d.bends?.[index] ?? undefined,
    },
    layout,
    t,
    end.clone().add(new T.Vector3(d.x, 0, d.z)),
  )
}

// Schematic breakout carriers keep simulated terminals distinct from a physical footprint.
export function blockModel(b: Block) {
  const g = group(),
    [w, d] = blockSize(b),
    kind = family(b)
  if (kind === 'bread') {
    box(g, white, 0, 1.5, 0, w, 3, d, 0.7)
    box(g, cream, 0, 3.05, 0, w - 2, 0.1, 3)
    b.pins.forEach((_, i) => {
      const [x, y, z] = localPin(b, i)
      box(g, chip, x, y - 0.1, z, 1.25, 0.2, 1.25)
    })
    print(
      g,
      0,
      3.23,
      0,
      w,
      3,
      (c) => {
        for (let col = 0; col < b.pins.length / 10; col += 1)
          text(c, String(col + 1), localPin(b, col * 10)[0], 0, 1.05, '#494745')
      },
      12,
    )
  } else {
    const source = kind === 'source',
      isNote = kind === 'note'
    box(g, isNote ? cream : source ? black : blue, 0, 1.4, 0, w, 2.6, d, 0.75)
    if (!isNote) {
      for (const side of [-1, 1]) screw(g, (w / 2 - 2) * side, 2.78, 0, 0.95)
      box(g, source ? red : chip, 0, 3.05, 0, w - 8, 0.7, 8, 0.32)
      if (kind === 'lights') {
        g.userData.lamps = ['#ff2214', '#ffc000', '#05ef48'].map((color, i) => {
          const lens = mat('#302829')
          lens.userData.dynamic = true
          lens.emissive.set(color)
          lens.emissiveIntensity = 0
          cyl(g, black, (i - 1) * 7, 3.8, 0, 3.15, 1)
          cyl(g, lens, (i - 1) * 7, 4.42, 0, 2.65, 0.8)
          return lens
        })
      }
      b.pins.forEach((_, i) => {
        const [x, y, z] = localPin(b, i)
        box(g, black, x, y - 0.95, z, 3.5, 1.8, 3.5, 0.2)
        cyl(g, gold, x, y, z, 1.04, 0.25)
        cyl(g, voidMat, x, y + 0.15, z, 0.62, 0.16)
      })
    }
    print(
      g,
      0,
      isNote ? 2.75 : 3.46,
      0,
      w,
      d,
      (c) => {
        const title = isNote ? b.note || 'Comment' : b.name
        const max = Math.floor((w - 9) / 1.16)
        const lines = isNote
          ? (title.match(/.{1,22}/g)?.slice(0, 7) ?? [])
          : [title.length > max ? title.slice(0, max - 1) + '…' : title]
        if (kind !== 'lights')
          lines.forEach((line, i) =>
            text(
              c,
              line,
              0,
              isNote ? (i - (lines.length - 1) / 2) * 2.5 : -1.2,
              1.68,
              isNote ? '#252526' : '#fafafa',
            ),
          )
        if (!isNote && kind !== 'lights')
          text(c, b.id + '   /   ' + kind.toUpperCase(), 0, 1.63, 1.14, source ? '#ffffff' : '#86ccff')
        b.pins.forEach((name, i) => {
          const [x, , z] = localPin(b, i)
          text(
            c,
            name.slice(0, 6),
            x,
            Math.sign(z) * 5.66,
            Math.min(1.36, 6 / Math.max(1, name.length)),
            '#fff',
          )
        })
      },
      16,
    )
  }
  g.add(contact(w, d))
  return batch(g)
}
