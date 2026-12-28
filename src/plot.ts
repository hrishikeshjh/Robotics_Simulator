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
