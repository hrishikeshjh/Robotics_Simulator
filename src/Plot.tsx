import { TraceReview } from './TraceReview'
import { createPortal } from 'react-dom'
import { useState } from 'react'
import { motionCsv, series, motionSeries, type MotionPoint } from './plot'
const colors = ['#285ce7', '#e65412', '#0c8974', '#9146da', '#213047', '#ba2584']
export function Plot({ serial, history }: { serial: string; history?: MotionPoint[] }) {
  const [frozen, freeze] = useState<MotionPoint[]>()
  const [source, select] = useState('serial')
  const mode = history ? source : 'serial'
  const live =
    mode === 'slip' ||
    mode === 'current' ||
    mode === 'speed' ||
    mode === 'distance' ||
    mode === 'force' ||
    mode === 'imu' ||
    mode === 'yaw' ||
    mode === 'position'
  const lines: { name: string; values: number[]; positions?: number[] }[] = live
    ? motionSeries(history!, mode)
    : series(serial)
  const controls = history && (
    <select aria-label="Plot source" value={source} onChange={(e) => select(e.target.value)}>
      <option value="serial">Serial</option>
      <option value="speed">Wheel RPM</option>
      <option value="position">Position (cm)</option>
      <option value="distance">Odometer vs travel (cm)</option>
      <option value="slip">Wheel slip (cm/s)</option>
      <option value="current">Motor current (A)</option>
      <option value="force">Contact (N)</option>
      <option value="imu">Acceleration (m/s²)</option>
      <option value="yaw">Yaw rate (°/s)</option>
    </select>
  )
  if (!lines.length || !lines[0].values.length)
    return (
      <div className="serialPlot">
        {controls}
        <pre>
          {live
            ? 'Run the rover to sample motion.'
            : 'Print numbers or labeled values like lux:720 on each line.'}
        </pre>
      </div>
    )
  const values = lines.flatMap((l) => l.values)
  const max = Math.max(...values),
    min = Math.min(...values)
  return (
    <div className="serialPlot">
      <div>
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
        {lines.map(({ name, values }, i) => (
          <span key={name} style={{ color: colors[i] }}>
            {name} {values.at(-1)}
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 400 120"
        preserveAspectRatio="none"
        role="img"
        aria-label={live ? 'Rover ' + mode + ' over simulated time' : 'Serial values by sample'}
      >
        {[10, 35, 60, 85, 110].map((y) => (
          <path key={y} d={'M0 ' + y + 'H400'} stroke="#dce1e8" />
        ))}
        {lines.map(({ name, values }, i) => (
          <polyline
            key={name}
            points={values
              .map((v, j) =>
                [
                  lines[i].positions
                    ? 400 * lines[i].positions[j]
                    : (400 * j) / Math.max(1, values.length - 1),
                  max === min ? 60 : 110 - ((v - min) * 100) / (max - min),
                ].join(','),
              )
              .join(' ')}
            fill="none"
            stroke={colors[i]}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <small>
        {min} – {max} ·{' '}
        {live
          ? (history![0].elapsed / 1e6).toFixed(1) +
            ' – ' +
            (history!.at(-1)!.elapsed / 1e6).toFixed(1) +
            ' s'
          : 'Last 200 lines'}
      </small>
    </div>
  )
}
