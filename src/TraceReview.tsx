import { useEffect, useRef, useState } from 'react'
import { compareTraces } from './calibration'
import { motionCsv, type MotionPoint } from './plot'
import { X } from 'lucide-react'
import './trace-review.css'
const units: Record<string, string> = {
  left: 'rpm',
  right: 'rpm',
  velocity: 'cm/s',
  slip: 'cm/s',
  contactForce: 'N',
  amps: 'A',
  voltage: 'V',
  range: 'cm',
  odometry: 'cm',
  travel: 'cm',
  acceleration: 'm/s²',
  yawRate: '°/s',
}
type Stats = ReturnType<typeof compareTraces>
function report(rows: Stats) {
  return (
    [
      'channel,unit,samples,rmse,maxError',
      ...rows.map((r) => [r.channel, units[r.channel], r.samples, r.rmse, r.maxError].join(',')),
    ].join('\n') + '\n'
  )
}
export function TraceReview({ history, close }: { history: MotionPoint[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [rows, setRows] = useState<Stats>([])
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  async function compare(file: File) {
    setRows([])
    warn('')
    setBusy(true)
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('Select a CSV smaller than 4 MiB.')
      const measured = await file.text()
      if (measured.trim() === motionCsv(history).trim())
        throw Error('This file matches the simulation. Choose an independent measurement.')
      setRows(compareTraces(motionCsv(history), measured))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const time = (i: number) => (history.at(i)!.elapsed / 1000).toFixed(1)
  const missing = ['slip', 'contactForce', 'voltage'].filter(
    (k) => !rows.some((r) => r.channel === k && r.samples >= 2),
  )
  return (
    <dialog className="traceReview" aria-label="Compare measurements" ref={dialog} onCancel={close}>
      <div>
        <h2>Compare measurements</h2>
        <button aria-label="Close comparison" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p>
        Frozen simulation · {time(0)} to {time(-1)} ms · {history.length} samples
      </p>
      <p>
        Choose a measured CSV with the same time origin. Start with <code>ms</code>, then include any matching
        channels. Missing values stay blank. Processing happens in this browser.
      </p>
      <code>ms,slip,contactForce,amps,voltage</code>
      <p>
        Use cm/s for wheel slip, N for force, A for current and V for pack voltage. Enable battery sag to
        record voltage. Custom chassis designs model contact force.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="Measured CSV"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void compare(f)
        }}
      />
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                <th>Channel</th>
                <th>Samples</th>
                <th>RMSE</th>
                <th>Max error</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.channel}>
                  <td>
                    {r.channel} ({units[r.channel]})
                  </td>
                  <td>{r.samples}</td>
                  <td>{+r.rmse.toPrecision(4)}</td>
                  <td>{+r.maxError.toPrecision(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {missing.length ? 'Fewer than two matching points for ' + missing.join(', ') + '. ' : ''}Errors
            use the channel units. Judge them against your instrument uncertainty and test tolerances.
          </p>
          <a
            download="comparison.csv"
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent(report(rows))}
          >
            Download errors
          </a>
        </>
      )}
    </dialog>
  )
}
