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
export function motionSeries(
  history: MotionPoint[],
  mode: 'slip' | 'current' | 'speed' | 'position' | 'distance' | 'force' | 'imu' | 'yaw',
) {
  const keys = (
    {
      slip: ['slip'],
      current: ['amps'],
      speed: ['left', 'right'],
      position: ['x', 'z'],
      distance: ['odometry', 'travel'],
      force: ['contactForce'],
      imu: ['acceleration'],
      yaw: ['yawRate'],
    } as const
  )[mode]
  const start = history[0]?.elapsed ?? 0
  const duration = (history.at(-1)?.elapsed ?? 0) - start
  return keys.map((key) => ({
    name: key,
    values: history.map((p) => +p[key].toFixed(1)),
    positions: history.map((p) => (p.elapsed - start) / (duration || 1)),
  }))
}

export const channels = [
  'left',
  'right',
  'velocity',
  'slip',
  'contactForce',
  'amps',
  'voltage',
  'range',
  'odometry',
  'travel',
  'acceleration',
  'yawRate',
] as const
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
