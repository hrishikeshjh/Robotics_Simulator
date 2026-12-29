import type { Circuit } from './circuit.ts'
export type Joint = {
  id: string
  parent?: string
  servo?: string
  x: number
  z: number
  length: number
  angle: number
  height: number
}
export type Drive = { kind: 'skid' | 'steer'; wheelbase: number; angle: number; servo?: string }
export type Assembly = { joints?: Joint[]; drive?: Drive }
export type Angles = Record<string, number>
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const bounded = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
const id = (v: unknown) => typeof v === 'string' && /^[a-z0-9-]{1,64}$/i.test(v)
export function validAssembly({ joints = [], drive }: Assembly) {
  if (
    drive !== undefined &&
    (!drive ||
      !['skid', 'steer'].includes(drive.kind) ||
      !bounded(drive.wheelbase, 5, 35) ||
      !bounded(drive.angle, -45, 45) ||
      (drive.servo !== undefined && !id(drive.servo)))
  )
    return false
  if (!Array.isArray(joints) || joints.length > 40) return false
  const seen = new Set<string>()
  for (const j of joints) {
    if (
      !j ||
      !id(j.id) ||
      seen.has(j.id) ||
      (j.parent !== undefined && !seen.has(j.parent)) ||
      (j.servo !== undefined && !id(j.servo)) ||
      !bounded(j.x, -30, 30) ||
      !bounded(j.z, -30, 30) ||
      !bounded(j.angle, -180, 180) ||
      !bounded(j.height, 0, 25) ||
      !bounded(j.length, 0, 30)
    )
      return false
    seen.add(j.id)
  }
  return true
}
export function mountOptions(c: Circuit) {
  return [
    ...(c.devices ?? []).map((d) => ({ id: d.id, name: d.model })),
    ...(c.blocks ?? []).map((b) => ({ id: b.id, name: b.name })),
    ...c.parts.filter((p) => p.kind !== 'wire').map((p) => ({ id: p.id, name: p.kind })),
  ]
}
export function detach(joints: Joint[], id: string) {
  return joints.filter((j) => j.id !== id).map((j) => (j.parent === id ? { ...j, parent: undefined } : j))
}
export function pruneAssembly(c: Circuit): Circuit {
  const d = c.course?.chassis
  if (!d?.joints && !d?.drive) return c
  const options = mountOptions(c)
  const valid = new Set(options.map((o) => o.id))
  const servo = (s?: string) => (s && options.some((o) => o.id === s && o.name === 'SG90') ? s : undefined)
  const joints = d.joints
    ?.filter((j) => valid.has(j.id))
    .map((j) => ({
      ...j,
      parent: j.parent && valid.has(j.parent) ? j.parent : undefined,
      servo: servo(j.servo),
    }))
  const drive = d.drive && { ...d.drive, servo: servo(d.drive.servo) }
  return { ...c, course: { ...c.course!, chassis: { ...d, joints, drive } } }
}
const rad = Math.PI / 180
function offset(key: string | undefined, angles: Angles) {
  return key && Object.hasOwn(angles, key) ? angles[key] - 90 : 0
}
export function steering(d?: Drive, angles: Angles = {}) {
  return d?.kind === 'steer' ? clamp(d.angle + offset(d.servo, angles), -45, 45) * rad : 0
}
export type Mount = { pivotX: number; pivotZ: number; x: number; z: number; angle: number }
export function resolveMounts(d?: Assembly, angles: Angles = {}) {
  const out = new Map<string, Mount>()
  for (const j of d?.joints ?? []) {
    const base = j.parent ? out.get(j.parent) : undefined
    const r = base?.angle ?? 0
    const pivotX = (base?.x ?? 0) + j.x * Math.cos(r) - j.z * Math.sin(r)
    const pivotZ = (base?.z ?? 0) + j.z * Math.cos(r) + j.x * Math.sin(r)
    const angle = r + (j.angle + offset(j.servo, angles)) * rad
    out.set(j.id, {
      pivotX,
      pivotZ,
      angle,
      x: pivotX + j.length * Math.cos(angle),
      z: pivotZ + j.length * Math.sin(angle),
    })
  }
  return out
}
export function wheels(d?: Drive): { x: number; side: number }[] {
  if (!d)
    return [
      { x: 0, side: -1 },
      { x: 0, side: 1 },
    ]
  if (d.kind === 'steer') return [...wheels(), { x: d.wheelbase, side: 0 }]
  return [-1, 1].flatMap((end) => [-1, 1].map((side) => ({ x: (end * d.wheelbase) / 2, side })))
}
