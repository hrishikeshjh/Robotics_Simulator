import type { Pose } from './rover.ts'
export function series(serial: string) {
  const rows = serial.split(/\r?\n/).slice(-201)
  if (!serial.endsWith('\n')) rows.pop()
  const traces = new Map<string, number[]>()
  for (const row of rows) {
    const fields = row.trim().split(/[\s,;]+/)
    fields.slice(0, 8).forEach((field, i) => {
      const match = /^(?:([\w.-]+):)?([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?)$/.exec(field)
      if (!match || !Number.isFinite(+match[2])) return
      const key = match[1] || 'CH ' + (i + 1)
      if (!traces.has(key) && traces.size < 6) traces.set(key, [])
      traces.get(key)?.push(+match[2])
    })
  }
  return Array.from(traces, ([name, values]) => ({ name, values }))
}

export type MotionPoint = Pick<
  Pose,
  | 'x'
  | 'z'
  | 'left'
  | 'right'
  | 'elapsed'
  | 'velocity'
  | 'voltage'
  | 'odometry'
  | 'travel'
  | 'acceleration'
  | 'yawRate'
  | 'contactForce'
  | 'slip'
  | 'amps'
  | 'range'
>
export function recordMotion(
  history: MotionPoint[],
  {
    x,
    z,
    left,
    right,
    elapsed,
    velocity,
    voltage,
    odometry,
    travel,
    acceleration,
    yawRate,
    contactForce,
    slip,
    amps,
    range,
  }: MotionPoint,
) {
  const prev = history.at(-1)
  if (prev && elapsed < prev.elapsed) history = []
  else if (prev && elapsed - prev.elapsed < 100000) return history
  return [
    ...history.slice(-199),
    {
      x,
      z,
      left,
      right,
      elapsed,
      velocity,
      voltage,
      odometry,
      travel,
      acceleration,
      yawRate,
      contactForce,
      slip,
      amps,
      range,
    },
  ]
}
// The channel order also fixes the CSV layout. Append new fields after existing ones.
export const units: Record<Exclude<keyof MotionPoint, 'elapsed'>, string> = {
  left: 'rpm',
  right: 'rpm',
  velocity: 'cm/s',
  slip: 'cm/s',
  contactForce: 'N',
  amps: 'A',
  voltage: 'V',
  range: 'cm',
  odometry: 'cm',
  travel: 'cm',
  acceleration: 'm/s²',
  yawRate: '°/s',
  x: 'cm',
  z: 'cm',
}
type Channel = keyof typeof units
export const channels = Object.keys(units) as Channel[]
export const motionPlots = {
  speed: { label: 'Wheel RPM', keys: ['left', 'right'] },
  position: { label: 'Position (cm)', keys: ['x', 'z'] },
  distance: { label: 'Odometer vs travel (cm)', keys: ['odometry', 'travel'] },
  velocity: { label: 'Velocity (cm/s)', keys: ['velocity'] },
  slip: { label: 'Wheel slip (cm/s)', keys: ['slip'] },
  current: { label: 'Motor current (A)', keys: ['amps'] },
  voltage: { label: 'Pack voltage (V)', keys: ['voltage'] },
  force: { label: 'Contact (N)', keys: ['contactForce'] },
  range: { label: 'Sonar range (cm)', keys: ['range'] },
  imu: { label: 'Acceleration (m/s²)', keys: ['acceleration'] },
  yaw: { label: 'Yaw rate (°/s)', keys: ['yawRate'] },
} as const satisfies Record<string, { label: string; keys: readonly Channel[] }>
export type MotionMode = keyof typeof motionPlots

export function motionSeries(history: MotionPoint[], mode: MotionMode) {
  const start = history[0]?.elapsed ?? 0
  const duration = (history.at(-1)?.elapsed ?? 0) - start
  const positions = history.map((p) => (p.elapsed - start) / (duration || 1))
  return motionPlots[mode].keys.map((key) => ({
    name: key,
    values: history.map((p) => p[key]),
    positions,
  }))
}

export function nearestSample(positions: number[], fraction: number) {
  return positions.reduce(
    (best, pos, i) => (Math.abs(pos - fraction) < Math.abs(positions[best] - fraction) ? i : best),
    0,
  )
}

// Keep missing readings as breaks instead of drawing through a disconnected supply.
export function plotSegments(values: number[], positions: number[] | undefined, min: number, max: number) {
  const segments: string[][] = []
  let points: string[] | undefined
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      points = undefined
      return
    }
    if (!points) {
      points = []
      segments.push(points)
    }
    const x = 400 * (positions?.[i] ?? i / Math.max(1, values.length - 1))
    const y = max === min ? 60 : 110 - ((v - min) * 100) / (max - min)
    points.push(x + ',' + y)
  })
  return segments.map((segment) => (segment.length === 1 ? segment[0] + ' ' + segment[0] : segment.join(' ')))
}

export function motionCsv(history: MotionPoint[]) {
  return (
    [
      'ms,' + channels.join(','),
      ...history.map((row) =>
        [
          row.elapsed / 1000,
          ...channels.map((k) => (Number.isFinite(row[k]) ? Number(row[k].toFixed(6)) : '')),
        ].join(','),
      ),
    ].join('\n') + '\n'
  )
}
