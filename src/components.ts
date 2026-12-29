// No executable payload. Inputs and outputs use least-significant pin first.
const models = {
  'half-adder': { inputs: ['A', 'B'], outputs: ['SUM', 'CARRY'], expected: (a: number, b: number) => a + b },
  'full-adder': {
    inputs: ['A', 'B', 'CIN'],
    outputs: ['SUM', 'COUT'],
    expected: (a: number, b: number, c: number) => a + b + c,
  },
  mux2: {
    inputs: ['A', 'B', 'SEL'],
    outputs: ['Y'],
    expected: (a: number, b: number, c: number) => (c ? b : a),
  },
  majority: {
    inputs: ['A', 'B', 'C'],
    outputs: ['Y'],
    expected: (a: number, b: number, c: number) => Number(a + b + c >= 2),
  },
  compare: {
    inputs: ['A', 'B'],
    outputs: ['LT', 'EQ', 'GT'],
    expected: (a: number, b: number) => (a < b ? 1 : a === b ? 2 : 4),
  },
}
export type Component = {
  schema: 1
  model: keyof typeof models
  version: string
  author: string
  license: string
  rows: number[]
}
export function verifyComponent(data: unknown): data is Component {
  if (!data || typeof data !== 'object') return false
  const c = data as Component
  if (
    c.schema !== 1 ||
    typeof c.model !== 'string' ||
    !Object.hasOwn(models, c.model) ||
    Object.keys(c).some((k) => !['schema', 'model', 'version', 'author', 'license', 'rows'].includes(k)) ||
    typeof c.version !== 'string' ||
    !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(c.version) ||
    ![c.author, c.license].every(
      (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 64 && !/[\x00-\x1f]/.test(v),
    )
  )
    return false
  const m = models[c.model]
  if (!Array.isArray(c.rows) || c.rows.length !== 2 ** m.inputs.length) return false
  for (let i = 0; i < c.rows.length; i++)
    if (c.rows[i] !== m.expected(i & 1, (i >> 1) & 1, (i >> 2) & 1)) return false
  return true
}
export const componentName = (c: Component) => 'Logic · ' + c.model + ' v' + c.version
export const componentPins = (c: Component) => [
  'VCC',
  'GND',
  ...models[c.model].inputs,
  ...models[c.model].outputs,
]
export const referenceComponents: Component[] = Object.entries({
  'half-adder': [0, 1, 1, 2],
  'full-adder': [0, 1, 1, 2, 1, 2, 2, 3],
  mux2: [0, 1, 0, 1, 0, 0, 1, 1],
  majority: [0, 0, 0, 1, 0, 1, 1, 1],
  compare: [2, 4, 1, 2],
}).map(([name, rows]) => ({
  model: name as Component['model'],
  schema: 1,
  author: 'Simtronix',
  license: 'ISC',
  version: '1.0.0',
  rows,
}))

export function logicOutputs(c: Component, read: (index: number) => unknown) {
  const input = models[c.model].inputs,
    voltage = read(0)
  if (typeof voltage !== 'number' || voltage < 2.7 || voltage > 5.5 || read(1) !== 0) return
  let row = 0
  for (let i = 0; i < input.length; i++) {
    const value = read(i + 2)
    if (typeof value !== 'number' || value < 0 || value > voltage + 0.3) return
    if (value >= voltage * 0.7) row |= 1 << i
    else if (value > voltage * 0.3) return
  }
  return models[c.model].outputs.map((_, i) => ({
    index: 2 + input.length + i,
    value: c.rows[row] & (1 << i) ? voltage : 0,
  }))
}
