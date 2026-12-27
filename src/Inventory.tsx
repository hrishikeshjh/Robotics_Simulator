import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Minus, Plus, Trash2 } from 'lucide-react'
import names from './parts-inventory.txt?raw'
import {
  adjustList,
  benchModel,
  fromPath,
  normalizePart,
  referenceKey,
  type Planned,
  type Reference,
} from './inventory'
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
export function Inventory({
  query,
  planned,
  change,
  onlyList,
  add,
  choose,
}: {
  query: string
  planned: Planned[]
  change: (items: Planned[]) => void
  onlyList: boolean
  add: (model: Model) => void
  choose: (kind: Kind, color?: string) => void
}) {
  const [docs, setDocs] = useState(false)
  const [paths, setPaths] = useState<Reference[]>()
  const [failed, setFailed] = useState(false)
  const [limit, setLimit] = useState(pageSize)
  useEffect(() => {
    if (!docs || paths || failed) return
    import('./component-paths.txt?raw')
      .then(({ default: raw }) => setPaths(raw.trim().split('\n').map(fromPath)))
      .catch(() => setFailed(true))
  }, [docs, paths, failed])
  useEffect(() => setLimit(pageSize), [query, docs, onlyList])
  const source = onlyList ? planned : docs ? paths : picker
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
  const quantities = new Map(planned.map((p) => [referenceKey(p), p.quantity]))
  return (
    <>
      {!onlyList && (
        <select
          className="inventorySource"
          aria-label="Catalog source"
          value={docs ? 'docs' : 'picker'}
          onChange={(e) => setDocs(e.target.value === 'docs')}
        >
          <option value="picker">Cirkit · Simulation Parts ({picker.length})</option>
          <option value="docs">Cirkit · Documentation index</option>
        </select>
      )}
      <div className="inventoryInfo" aria-live="polite">
        {!source ? (
          failed ? (
            'Index unavailable. Reload to try again.'
          ) : (
            'Loading index…'
          )
        ) : (
          <>
            {matches.length.toLocaleString('en-US')}{' '}
            {onlyList ? 'planned items' : docs ? 'component links' : 'entries'} ·{' '}
            {onlyList
              ? 'Saved with this project'
              : docs
                ? 'Check exact specs at source'
                : 'Use + to plan. Bench models are labeled.'}
          </>
        )}
      </div>
      <div className="choices inventoryRows" key={String(onlyList) + docs + query}>
        {matches.slice(0, limit).map((item) => {
          const key = referenceKey(item),
            quantity = quantities.get(key) ?? 0,
            model = benchModel(item),
            accessibleName = item.name + (item.path ? ' ' + key.slice(0, 8) : '')
          const color = !item.path && ledColors.get(item.name)
          const label =
            model || (color ? 'LED' : !item.path && item.name === 'Resistor' ? 'Resistor' : undefined)
          return (
            <div className="inventoryItem" key={key}>
              <div>
                {item.path ? (
                  <a
                    href={'https://docs.cirkitdesigner.com/component/' + item.path}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.name} <ArrowUpRight />
                  </a>
                ) : (
                  item.name
                )}
                {label ? (
                  <button
                    className="benchLink"
                    onClick={() =>
                      model ? add(model) : choose(color ? 'led' : 'resistor', color || undefined)
                    }
                  >
                    Place {label} <ArrowUpRight />
                  </button>
                ) : (
                  <small>{item.path ? 'ID ' + key.slice(0, 8) + ' · ' : ''}Reference only</small>
                )}
              </div>
              {!!quantity && (
                <>
                  <button
                    aria-label={'Remove one ' + accessibleName}
                    onClick={() => change(adjustList(planned, item, -1))}
                  >
                    {quantity === 1 ? <Trash2 /> : <Minus />}
                  </button>
                  <span>{quantity}</span>
                </>
              )}
              <button
                aria-label={'Plan one ' + accessibleName}
                disabled={quantity === 999 || (!quantity && planned.length >= 1000)}
                onClick={() => change(adjustList(planned, item, 1))}
              >
                <Plus />
              </button>
            </div>
          )
        })}
        {source && !matches.length && (
          <p>
            {onlyList && !planned.length
              ? 'Use + in Catalog to plan parts for this project.'
              : 'No matches. Try a shorter model number.'}
          </p>
        )}
        {matches.length > limit && (
          <button className="moreParts" onClick={() => setLimit(limit + pageSize)}>
            Show {Math.min(pageSize, matches.length - limit)} more
          </button>
        )}
      </div>
    </>
  )
}
