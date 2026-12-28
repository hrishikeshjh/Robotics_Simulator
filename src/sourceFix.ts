import type { Circuit } from './circuit.ts'
import { gpio } from './hardware.ts'

export type SourceEdit = {
  line: number
  column: number
  before: string
  after: string
  device: string
  pin: string
  expected: string
}
export function maskSketch(code: string) {
  // Keep offsets in UTF-16 so CodeMirror can select the original text.
  return code.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (s) =>
    s.replace(/[^\r\n]/g, ' '),
  )
}
// Derive code edits from a validated, unambiguous wiring proposal. No
// generated model text enters the editor, and the two fixes are alternatives.
export function sourceEdits(c: Circuit, proposed: Circuit, code: string) {
  const edits: SourceEdit[] = []
  if (!code || c.devices === proposed.devices) return edits
  const clean = maskSketch(code)
  if (/^\s*#\s*(?:if|else|elif|define)|\\\r?\n/m.test(clean) || code.includes('R"')) return edits
  const lines = code.split('\n')
  const target = c.target ?? 'uno'
  for (const d of c.devices ?? []) {
    const other = proposed.devices?.find((o) => o.id === d.id)
    if (!other) continue
    d.pins.forEach((n, i) => {
      const old = other.pins[i]
      if (n === old) return
      let pattern: RegExp
      if (d.model === 'SG90') pattern = /\.attach\s*\(\s*(\d+)\s*[,)]/dg
      else if (d.model === 'DHT11' || d.model === 'DHT22')
        pattern = new RegExp('\\bDHT\\s+\\w+\\s*\\(\\s*(\\d+)\\s*,\\s*' + d.model + '\\s*\\)', 'gd')
      else {
        const key =
          d.id === 'sonar'
            ? i
              ? 'echo'
              : 'trig'
            : d.id === 'line-left'
              ? 'irL'
              : d.id === 'line-right'
                ? 'irR'
                : ''
        if (!c.course || !key) return
        pattern = new RegExp('\\b' + key + '\\s*=\\s*(\\d+)\\s*[,;]', 'gd')
      }
      const matches = Array.from(clean.matchAll(pattern))
      if (matches.length !== 1 || matches[0][1] !== String(old)) return
      const start = matches[0].indices?.[1]?.[0]
      if (start === undefined) return
      const line = clean.slice(0, start).split('\n').length
      const column = start - clean.lastIndexOf('\n', start - 1) - 1
      const before = lines[line - 1]
      const after = before.slice(0, column) + n + before.slice(column + String(old).length)
      edits.push({
        line,
        column,
        before,
        after,
        device: d.id,
        pin: gpio(n, target),
        expected: gpio(old, target),
      })
    })
  }
  return edits
}
export function applyEdit(code: string, edit: SourceEdit) {
  const lines = code.split('\n')
  if (lines[edit.line - 1] !== edit.before) return code
  lines[edit.line - 1] = edit.after
  const next = lines.join('\n')
  return next.length <= 32000 ? next : code
}
