import { series } from './plot'
const colors = ['#285ce7', '#e65412', '#0c8974', '#9146da', '#213047', '#ba2584']
export function Plot({ serial }: { serial: string }) {
  const lines = series(serial)
  if (!lines.length) return <pre>Print numbers or labeled values like lux:720 on each line.</pre>
  const values = lines.flatMap((l) => l.values)
  const max = Math.max(...values),
    min = Math.min(...values)
  return (
    <div className="serialPlot">
      <div>
        {lines.map(({ name, values }, i) => (
          <span key={name} style={{ color: colors[i] }}>
            {name} {values.at(-1)}
          </span>
        ))}
      </div>
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" role="img" aria-label="Serial values by sample">
        {[10, 35, 60, 85, 110].map((y) => (
          <path key={y} d={'M0 ' + y + 'H400'} stroke="#dce1e8" />
        ))}
        {lines.map(({ name, values }, i) => (
          <polyline
            key={name}
            points={values
              .map((v, j) =>
                [
                  (400 * j) / Math.max(1, values.length - 1),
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
        {min} – {max} · Last 200 lines
      </small>
    </div>
  )
}
