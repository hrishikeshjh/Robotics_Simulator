import { validAssembly, wheels, type Assembly } from './assembly.ts'
// Centimetres relative to the axle midpoint. Positive z is right.
export type Panel = { x: number; z: number; length: number; width: number }
export type Chassis = Assembly & {
  panels: Panel[]
  track: number
  sonarX: number
  sonarZ: number
  batteryX: number
  batteryZ: number
  driveRatio: number
  reverseLeft: boolean
  reverseRight: boolean
  mass: number
  friction: number
}
export const standardChassis = (): Chassis => ({
  panels: [{ x: 0, z: 0, length: 17, width: 12 }],
  track: 15,
  sonarX: 7,
  sonarZ: 0,
  batteryX: -2,
  batteryZ: 0,
  driveRatio: 1,
  reverseLeft: false,
  reverseRight: false,
  mass: 600,
  friction: 0.75,
})
export function validChassis(v: Chassis) {
  const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max
  return (
    !!v &&
    validAssembly(v) &&
    Array.isArray(v.panels) &&
    v.panels.length >= 1 &&
    v.panels.length <= 12 &&
    v.panels.every(
      (p) =>
        p &&
        inRange(p.x, -20, 20) &&
        inRange(p.z, -20, 20) &&
        inRange(p.length, 2, 40) &&
        inRange(p.width, 2, 40),
    ) &&
    inRange(v.track, 8, 40) &&
    inRange(v.sonarX, -25, 25) &&
    inRange(v.sonarZ, -20, 20) &&
    inRange(v.batteryX, -20, 20) &&
    inRange(v.batteryZ, -20, 20) &&
    inRange(v.driveRatio, 0.25, 3) &&
    typeof v.reverseLeft === 'boolean' &&
    typeof v.reverseRight === 'boolean' &&
    inRange(v.mass, 100, 5000) &&
    inRange(v.friction, 0.05, 1.5)
  )
}

export function sonarOrigin(
  s: { x: number; z: number; yaw: number },
  c?: Chassis,
  mount?: { x: number; z: number },
) {
  const x = mount?.x ?? c?.sonarX ?? 7,
    z = mount?.z ?? c?.sonarZ ?? 0,
    dx = Math.cos(s.yaw),
    dz = Math.sin(s.yaw)
  return { x: s.x + dx * x - dz * z, z: s.z + dz * x + dx * z }
}

// Separating axes of the obstacle and the rotated local rectangle.
export function contact(
  p: Panel,
  x: number,
  z: number,
  yaw: number,
  b: { x: number; z: number; w: number; d: number },
) {
  const a = Math.cos(yaw),
    s = Math.sin(yaw),
    u = Math.abs(a),
    v = Math.abs(s)
  const dx = 2 * (x + a * p.x - s * p.z - b.x),
    dz = 2 * (z + s * p.x + a * p.z - b.z)
  return (
    Math.abs(dx) < b.w + u * p.length + v * p.width &&
    Math.abs(dz) < b.d + v * p.length + u * p.width &&
    Math.abs(dx * a + dz * s) < p.length + u * b.w + v * b.d &&
    Math.abs(-dx * s + dz * a) < p.width + v * b.w + u * b.d
  )
}
export function footprint(c: Chassis, radius: number) {
  return [
    ...c.panels,
    ...wheels(c.drive).map(({ x, side }) => ({ x, z: (side * c.track) / 2, length: radius * 2, width: 3.8 })),
  ]
}

export function traction(previous: number, target: number, dt: number, c: Chassis, grade: number) {
  // cm/s. Limit contact acceleration by both normal load and available force (2 N per motor).
  const bound = Math.min(981 * c.friction * Math.cos(grade), 400000 / c.mass) * dt
  return previous + Math.min(bound, Math.max(-bound, target - previous))
}
