import { componentName } from './components'
import { installed } from './componentStore'
import { regulator } from './regulators'
import { compactDriver } from './blockSignals'
import { matrixName } from './matrix'
import { stepperDriver } from './stepper'
import { chip } from './bus'
import { family, type Block } from './blocks'
import { useEffect, useMemo, useState } from 'react'
import { CircuitBoard, Cable, Plus, Zap, SlidersHorizontal } from 'lucide-react'
import names from './parts-inventory.txt?raw'
import { benchModel, fromPath, normalizePart, referenceKey, type Reference } from './inventory'
import type { Model } from './hardware'
import type { Kind } from './circuit'
const picker: Reference[] = names
  .trim()
  .split('\n')
  .map((name) => ({ name }))
const ledColors = new Map([
  ['LED Two Pin (Blue)', '#217aff'],
  ['LED Two Pin (Red)', '#ff2414'],
  ['LED Two Pin (Green)', '#16a061'],
  ['LED Two Pin (Yellow)', '#efac15'],
])
const pageSize = 30
const descriptions: Record<string, string> = {
  source: 'Adjustable DC supply',
  bread: 'Connected strips · 5 holes per net',
  digital: 'Interactive digital signal',
  analog: 'Adjustable analog signal',
  driver: 'Dual H-bridge · ideal digital control',
  motor: 'Terminal voltage & direction',
  relay: 'Active-high relay contacts',
  switch: 'Open or close contact',
  spdt: 'Changeover switch',
  dip: '8 independent switches',
  keypad: 'Interactive row and column matrix',
  pairs: 'Paired contacts',
  join: 'Shared connection',
  lights: 'Three light indicators',
  load: 'Terminal voltage monitor',
  note: 'Editable bench label',
  io: 'Editable pin I/O',
}
export function Inventory({
  query,
  place,
  docs,
  add,
  choose,
  saved,
  inspect,
}: {
  query: string
  place: (item: Reference) => void
  docs: boolean
  add: (model: Model) => void
  choose: (kind: Kind, color?: string) => void
  saved?: Block[]
  inspect: (id: string) => void
}) {
  const [paths, setPaths] = useState<Reference[]>()
  const [failed, setFailed] = useState(false)
  const [limit, setLimit] = useState(pageSize)
  useEffect(() => {
    if (!docs || paths || failed) return
    import('./component-paths.txt?raw')
      .then(({ default: raw }) => setPaths(raw.trim().split('\n').map(fromPath)))
      .catch(() => setFailed(true))
  }, [docs, paths, failed])
  useEffect(() => setLimit(pageSize), [query, docs, saved])
  const catalog = useMemo<Reference[]>(
    () => [...installed().map((component) => ({ name: componentName(component), component })), ...picker],
    [],
  )
  const source = saved ?? (docs ? paths : catalog)
  const matches = useMemo(() => {
    const term = normalizePart(query)
    if (!term) return source ?? []
    const first: Reference[] = [],
      rest: Reference[] = []
    for (const item of source ?? []) {
      const name = normalizePart(item.name)
      if (name === term) first.push(item)
      else if (
        name.includes(term) ||
        (term.length >= 8 && normalizePart(item.path?.slice(0, 36) ?? '').startsWith(term))
      )
        rest.push(item)
    }
    return first.concat(rest)
  }, [query, source])
  return (
    <>
      <div className="inventoryInfo" aria-live="polite">
        {!source ? (
          failed ? (
            'Index unavailable. Reload to try again.'
          ) : (
            'Loading parts…'
          )
        ) : (
          <>
            {matches.length.toLocaleString('en-US')}{' '}
            {docs ? 'names · Define pins after placement' : 'matches · Select a part'}
          </>
        )}
      </div>
      <div className="choices inventoryRows" key={String(docs) + query}>
        {matches.slice(0, limit).map((item) => {
          const existing = saved?.find((b) => b === item)
          const key = existing?.id ?? referenceKey(item),
            model = benchModel(item)
          const color = !item.path ? ledColors.get(item.name) : undefined
          const resistor = !item.path && item.name === 'Resistor'
          const kind = family(item)
          const rail = regulator(item)
          const Icon =
            model || color || resistor
              ? CircuitBoard
              : kind === 'source'
                ? Zap
                : kind === 'io'
                  ? SlidersHorizontal
                  : Cable
          return (
            <button
              key={key}
              onClick={() =>
                existing
                  ? inspect(existing.id)
                  : model
                    ? add(model)
                    : color || resistor
                      ? choose(color ? 'led' : 'resistor', color)
                      : place(item)
              }
            >
              <Icon />
              <span>
                {existing ? existing.id + ' · ' : ''}
                {item.name}
                <small>
                  {'component' in item
                    ? 'Verified logic · Installed'
                    : model
                      ? 'Simulate · ' + model
                      : color || resistor
                        ? 'Breadboard component'
                        : item.path
                          ? 'Custom I/O · ' + key.slice(0, 8)
                          : rail
                            ? 'Regulator · ' + rail.out + ' V output'
                            : compactDriver(item.name)
                              ? 'Dual H-bridge · Averaged PWM'
                              : item.name === matrixName
                                ? 'SPI · 8 × 8 LED matrix'
                                : stepperDriver(item.name)
                                  ? 'STEP / DIR · Commanded angle'
                                  : chip(item)
                                    ? 'I²C · Register or display model'
                                    : descriptions[kind]}
                </small>
              </span>
              {!existing && <Plus />}
            </button>
          )
        })}
        {source && !matches.length && <p>No matches. Try a shorter model number.</p>}
        {matches.length > limit && (
          <button className="moreParts" onClick={() => setLimit(limit + pageSize)}>
            Show {Math.min(pageSize, matches.length - limit)} more
          </button>
        )}
      </div>
    </>
  )
}
