import { TraceReview } from './TraceReview'
import { createPortal } from 'react-dom'
import { useState } from 'react'
import {
  motionCsv,
  series,
  motionSeries,
  motionPlots,
  nearestSample,
  plotSegments,
  type MotionPoint,
  type MotionMode,
} from './plot'
const colors = ['#285ce7', '#e65412', '#0c8974', '#9146da', '#213047', '#ba2584']

export function Plot({ serial, history }: { serial: string; history?: MotionPoint[] }) {
  const [frozen, freeze] = useState<MotionPoint[]>()
  const [selected, inspect] = useState<MotionPoint>()
  const [source, select] = useState<MotionMode | 'serial'>('serial')
  const mode = history ? source : 'serial'
  const live = mode !== 'serial'
  const lines: { name: string; values: number[]; positions?: number[] }[] = live
    ? motionSeries(history!, mode)
    : series(serial)
  const controls = history && (
    <select aria-label="Plot source" value={source} onChange={(e) => select(e.target.value as typeof source)}>
      <option value="serial">Serial</option>
      {Object.entries(motionPlots).map(([key, plot]) => (
        <option key={key} value={key}>
          {plot.label}
        </option>
      ))}
    </select>
  )
  const values = lines.flatMap((l) => l.values).filter(Number.isFinite)
  if (!values.length)
    return (
      <div className="serialPlot">
        {controls}
        <pre>
          {live
            ? history?.length
              ? 'No pack reading. Check the U1 battery supply.'
              : 'Run the rover to sample motion.'
            : 'Print numbers or labeled values like lux:720 on each line.'}
        </pre>
      </div>
    )
  const max = Math.max(...values),
    min = Math.min(...values)
  // Retain the same observation across plot changes, even as the live window rolls.
  const pinned = live && selected ? history!.indexOf(selected) : -1
  const index = pinned >= 0 ? pinned : (history?.length ?? 0) - 1
  const stamp = live ? +(history![index].elapsed / 1000).toFixed(3) + ' ms' : ''
  const format = (v: number) => (!Number.isFinite(v) ? '—' : live ? String(+v.toPrecision(5)) : String(v))
  const labels = lines.map(
    ({ name, values }) => name + ' ' + format(values[live ? index : values.length - 1]),
  )
  return (
    <div className="serialPlot">
      <div className="plotControls">
        {controls}
        {live && history?.length ? (
          <a
            download="rover.csv"
            href="#"
            onClick={(e) => {
              e.currentTarget.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(motionCsv(history))
            }}
          >
            CSV
          </a>
        ) : null}
        {live && history && history.length > 1 && (
          <button className="compareTrace" onClick={() => freeze(history)}>
            Compare
          </button>
        )}
        {frozen &&
          createPortal(<TraceReview history={frozen} close={() => freeze(undefined)} />, document.body)}
        {labels.map((label, i) => (
          <span key={lines[i].name} style={{ color: colors[i] }}>
            {label}
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 400 120"
        preserveAspectRatio="none"
        role={live ? 'slider' : 'img'}
        tabIndex={live ? 0 : undefined}
        aria-label={live ? motionPlots[mode].label + ' over simulated time' : 'Serial values by sample'}
        aria-valuemin={live ? 0 : undefined}
        aria-valuemax={live ? history!.length - 1 : undefined}
        aria-valuenow={live ? index : undefined}
        aria-valuetext={live ? stamp + ', ' + labels.join(', ') : undefined}
        onPointerDown={
          live
            ? (e) => {
                if (e.button !== 0) return
                const { left, width } = e.currentTarget.getBoundingClientRect()
                inspect(history![nearestSample(lines[0].positions!, (e.clientX - left) / width)])
                e.currentTarget.focus()
              }
            : undefined
        }
        onKeyDown={
          live
            ? (e) => {
                const rows = history!
                switch (e.key) {
                  case 'ArrowLeft':
                  case 'ArrowDown':
                    inspect(rows[Math.max(0, index - 1)])
                    break
                  case 'ArrowRight':
                  case 'ArrowUp':
                    inspect(rows[index + 1])
                    break
                  case 'Home':
                    inspect(rows[0])
                    break
                  case 'End':
                  case 'Escape':
                    inspect(undefined)
                    break
                  default:
                    return
                }
                e.preventDefault()
                e.stopPropagation()
              }
            : undefined
        }
      >
        {[10, 35, 60, 85, 110].map((y) => (
          <path key={y} d={'M0 ' + y + 'H400'} stroke="#dce1e8" />
        ))}
        {lines.map(({ name, values, positions }, i) => (
          <g key={name} fill="none" stroke={colors[i]} strokeWidth="2" strokeLinecap="round">
            {plotSegments(values, positions, min, max).map((points, j) => (
              <polyline key={j} points={points} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        ))}
        {pinned >= 0 && (
          <path
            d={'M' + 400 * lines[0].positions![pinned] + ' 0v120'}
            stroke="#213047"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <small>
        {format(min)} – {format(max)} ·{' '}
        {live ? (
          pinned >= 0 ? (
            <>
              {stamp} · <button onClick={() => inspect(undefined)}>Latest</button>
            </>
          ) : (
            (history![0].elapsed / 1e6).toFixed(1) +
            ' – ' +
            (history!.at(-1)!.elapsed / 1e6).toFixed(1) +
            ' s · Select a point'
          )
        ) : (
          'Last 200 lines'
        )}
      </small>
    </div>
  )
}
