import { channels } from './plot.ts'
type Channel = (typeof channels)[number]
type Row = { ms: number; values: Map<Channel, number> }
function parse(csv: string) {
  const [header, ...lines] = csv.trim().split(/\r?\n/)
  const [time, ...columns] = header.split(',')
  const keys = columns.filter((k): k is Channel => channels.some((c) => c === k))
  if (time !== 'ms' || new Set(keys).size !== keys.length || !keys.length || keys.length !== columns.length)
    throw Error('Use ms and recognized measurement columns')
  let last = -1
  const rows: Row[] = lines.map((line) => {
    const [t, ...cells] = line.split(','),
      ms = Number(t)
    if (!t.trim() || !Number.isFinite(ms) || ms <= last || ms < 0 || cells.length !== keys.length)
      throw Error('Expected increasing timestamps and matching columns')
    last = ms
    const values = new Map<Channel, number>()
    cells.forEach((cell, i) => {
      if (!cell.trim()) return
      const v = Number(cell)
      if (!Number.isFinite(v)) throw Error('Invalid sample')
      values.set(keys[i], v)
    })
    return { ms, values }
  })
  if (rows.length < 2) throw Error('Need two or more rows')
  return rows
}
export function compareTraces(simulated: string, measured: string) {
  const model = parse(simulated),
    bench = parse(measured)
  const stats = new Map<Channel, { count: number; sum: number; peak: number }>()
  let i = 1
  for (const row of bench) {
    while (i < model.length && model[i].ms < row.ms) i++
    if (i === model.length || row.ms < model[0].ms) continue
    const a = model[i - 1],
      b = model[i],
      f = (row.ms - a.ms) / (b.ms - a.ms)
    for (const [key, value] of row.values) {
      const x = a.values.get(key),
        y = b.values.get(key)
      if ((x === undefined && f !== 1) || (y === undefined && f !== 0)) continue
      const error = Math.abs(value - ((x ?? 0) * (1 - f) + (y ?? 0) * f))
      const s = stats.get(key) ?? { count: 0, sum: 0, peak: 0 }
      s.count++
      s.sum += error * error
      s.peak = Math.max(s.peak, error)
      stats.set(key, s)
    }
  }
  if (!stats.size) throw Error('No overlapping measurements')
  return Array.from(stats, ([channel, s]) => ({
    channel,
    samples: s.count,
    rmse: Math.sqrt(s.sum / s.count),
    maxError: s.peak,
  }))
}
