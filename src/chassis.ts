// Centimetres relative to the axle midpoint. Positive z is right.
export type Panel = { x: number; z: number; length: number; width: number }
export type Chassis = {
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

export function sonarOrigin(s: { x: number; z: number; yaw: number }, c?: Chassis) {
  const x = c?.sonarX ?? 7,
    z = c?.sonarZ ?? 0,
    dx = Math.cos(s.yaw),
    dz = Math.sin(s.yaw)
  return { x: s.x + dx * x - dz * z, z: s.z + dz * x + dx * z }
}
