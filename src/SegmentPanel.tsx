import { type Block } from './blocks'
import { displayType, litSegments } from './segments'

const strokes = [
  'M6 4H22',
  'M24 6V21',
  'M24 27V42',
  'M6 44H22',
  'M4 27V42',
  'M4 6V21',
  'M6 24H22',
  'M30 44h.1',
]
export function SegmentPanel({ block, read }: { block: Block; read: (index: number) => unknown }) {
  const type = displayType(block)
  if (!type) return null
  const rows = litSegments(block, read)
  if (!rows) return <small>Restore the original terminal labels to see the segment display.</small>
  const bars = type.bars
  const labels = rows.map((r, i) => {
    const names = r.flatMap((on, j) => (on ? [bars ? String(j + 1) : 'ABCDEFG'.charAt(j) || 'DP'] : []))
    return (bars ? 'Bars' : 'Digit ' + (i + 1)) + ' lit · ' + (names.join(' ') || 'none')
  })
  return (
    <>
      <svg
        role="img"
        aria-label={labels.join(', ')}
        viewBox={'0 0 ' + (bars ? bars * 13 + 6 : 36 * rows.length) + ' 50'}
        style={{
          display: 'block',
          margin: '10px auto',
          padding: 8,
          background: '#142138',
          borderRadius: 8,
          height: 94,
          width: type.digits === 1 ? 84 : 240,
          maxWidth: '100%',
        }}
      >
        {rows.map((row, d) => (
          <g key={d} transform={'translate(' + d * 36 + ' 0)'}>
            {row.map((on, i) =>
              bars ? (
                <rect
                  key={i}
                  x={6 + 13 * i}
                  y={6}
                  width={10}
                  height={38}
                  rx={2}
                  fill={on ? '#ff4c40' : '#2c3a51'}
                />
              ) : (
                <path
                  key={i}
                  d={strokes[i]}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  stroke={on ? '#ff5849' : '#2c3a51'}
                />
              ),
            )}
          </g>
        ))}
      </svg>
      <small>
        {bars
          ? 'Drive each A high relative to its matching K.'
          : 'Common cathode · Drive COM or a digit select low and segments high.'}{' '}
        Shows instantaneous voltage at 2 V or above. No load current or persistence.
      </small>
    </>
  )
}
