import { decode, type Protocol } from './decode'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play } from 'lucide-react'
import { boardPins, type Circuit } from './circuit'
import { gpio } from './hardware'
import { HISTORY_US, levelAt, pulseStats, type Edge, type SignalHistory } from './signals'
import './scope.css'

const time = (us: number) =>
  us >= 1e6
    ? +(us / 1e6).toFixed(6) + ' s'
    : us >= 1000
      ? +(us / 1000).toFixed(3) + ' ms'
      : +us.toFixed(2) + ' µs'
const frequency = (hz: number) => (hz >= 1000 ? +(hz / 1000).toFixed(3) + ' kHz' : +hz.toFixed(2) + ' Hz')
const windows = [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000, 2500000, HISTORY_US]
const colors = ['#68baff', '#52e4bf']
type Row = { pin: string; edges: Edge[]; clipped: boolean }

function plot(ctx: CanvasRenderingContext2D, rows: Row[], end: number, span: number) {
  const { width, height } = ctx.canvas
  const start = end - span
  ctx.clearRect(0, 0, width, height)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#293c59'
  ctx.beginPath()
  for (let i = 1; i < 10; i++) {
    ctx.moveTo((width * i) / 10, 0)
    ctx.lineTo((width * i) / 10, height)
  }
  for (let i = 1; i < 8; i++) {
    ctx.moveTo(0, (height * i) / 8)
    ctx.lineTo(width, (height * i) / 8)
  }
  ctx.stroke()
  const band = height / rows.length
  rows.forEach(({ edges }, index) => {
    const y = (level: number) => band * (index + (level ? 0.2 : 0.8))
    let level = levelAt(edges, start)
    ctx.beginPath()
    if (level !== null) ctx.moveTo(0, y(level))
    for (const edge of edges) {
      if (edge.us <= start) continue
      if (edge.us > end) break
      const x = (width * (edge.us - start)) / span
      if (level !== null) ctx.lineTo(x, y(level))
      if (edge.level !== null) {
        if (level === null) ctx.moveTo(x, y(edge.level))
        else ctx.lineTo(x, y(edge.level))
      }
      level = edge.level
    }
    if (level !== null) ctx.lineTo(width, y(level))
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.strokeStyle = colors[index]
    ctx.stroke()
  })
}

function saveCsv(rows: Row[], start: number, end: number) {
  const samples = rows
    .flatMap(({ pin, edges }) => {
      const first = Math.max(start, 0)
      const initial = { us: first, level: levelAt(edges, first) }
      return [initial, ...edges.filter((e) => e.us > first && e.us <= end)].map((e) => ({ ...e, pin }))
    })
    .sort((a, b) => a.us - b.us)
  const content = ['time_us,pin,level', ...samples.map((e) => [e.us, e.pin, e.level ?? 'Z'].join(','))].join(
    '\n',
  )
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.download = 'simtronix-signals.csv'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type CaptureProps = {
  history: SignalHistory
  paused: boolean
  togglePause: () => void
}

export function Scope({
  circuit,
  primary,
  select,
  history,
  ms,
  logic,
  paused,
  togglePause,
}: CaptureProps & {
  circuit: Circuit
  primary: string
  select: (pin: string) => void
  ms: number
  logic: boolean
}) {
  const target = circuit.target ?? 'uno'
  const modeled = target === 'esp32' || !!circuit.devices?.length || !!circuit.blocks?.length
  const pins = useMemo(() => Object.keys(boardPins(target)).filter((p) => /^(IO|D|A)\d+$/.test(p)), [target])
  const servo = circuit.devices?.find((d) => d.model === 'SG90')
  const [secondary, setSecondary] = useState(
    servo ? gpio(servo.pins[0], target) : target === 'uno' ? 'D5' : 'IO19',
  )
  const [decoder, protocol] = useState<Protocol | ''>('')
  const [baud, rate] = useState(9600)
  const [windowUs, setWindowUs] = useState(0)
  const [back, setBack] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = Math.round(ms * 1000 * 16) / 16
  const second = secondary === primary ? pins.find((id) => id !== primary)! : secondary
  const channels = logic ? [primary, second] : [primary]
  const rows = channels.map((pin) => ({ pin, ...history.read(pin, now) }))
  const periods = rows.map((row) => pulseStats(row.edges, now)?.period ?? 0)
  const longest = Math.max(...periods)
  const span = windowUs || (longest ? (windows.find((w) => w >= longest * 2.1) ?? HISTORY_US) : 1000000)
  const maxBack = Math.max(0, Math.min(HISTORY_US, now) - span)
  const offset = paused ? Math.min(maxBack, back) : 0
  const end = now - offset
  const truncated = rows.some((row) => row.availableFrom > end - span)
  const words =
    logic && decoder
      ? decode(decoder, rows[0].edges, rows[1].edges, end - span, end, baud).slice(
          decoder === 'I²C' ? -160 : -30,
        )
      : []
  useEffect(() => {
    if (!paused) setBack(0)
  }, [paused])
  useEffect(() => {
    plot(canvas.current!.getContext('2d')!, rows, end, span)
  })
  const missing = !rows.some(
    ({ edges }) =>
      levelAt(edges, end - span) !== null ||
      edges.some((edge) => edge.us > end - span && edge.us <= end && edge.level !== null),
  )
  return (
    <div className="instrument">
      <div className="scopeChannels">
        {rows.map(({ pin }, i) => (
          <label key={i}>
            <span>CH{i + 1}</span>
            <select
              aria-label={'Channel ' + (i + 1)}
              value={pin}
              onChange={(e) => {
                if (i) setSecondary(e.target.value)
                else {
                  if (e.target.value === second && pins.includes(primary)) setSecondary(primary)
                  select(e.target.value)
                }
              }}
            >
              {!pins.includes(pin) && <option value={pin}>{pin}</option>}
              {pins
                .filter((id) => !i || id !== primary)
                .map((id) => (
                  <option key={id}>{id}</option>
                ))}
            </select>
          </label>
        ))}
        <button title={paused ? 'Resume capture' : 'Pause capture'} onClick={togglePause} disabled={!ms}>
          {paused ? <Play /> : <Pause />}
        </button>
        <button
          title="Download visible signals as CSV"
          disabled={!ms || missing}
          onClick={() => saveCsv(rows, end - span, end)}
        >
          <Download />
        </button>
      </div>
      <div className="scopePlot">
        <div className="scopeAxis">
          {rows.map(({ pin }, i) => (
            <div key={i}>
              <span>{logic ? 'CH' + (i + 1) + '  1' : target === 'uno' ? '5 V' : '3.3 V'}</span>
              <span>{logic ? '0' : '0 V'}</span>
            </div>
          ))}
        </div>
        <canvas
          ref={canvas}
          width="760"
          height="256"
          aria-label={logic ? 'Two-channel logic analyzer' : 'GPIO voltage oscilloscope'}
        />
        {(!ms || missing) && (
          <span className="scopeEmpty">{!ms ? 'Run to capture signals' : 'Select a driven GPIO'}</span>
        )}
        <div className="scopeTime">
          <span>{end < span ? '−' + time(span - end) : time(end - span)}</span>
          <span>{time(span / 10)}/div</span>
          <span>{time(end)}</span>
        </div>
      </div>
      <div className="scopeRange">
        <span>
          {paused ? 'Paused' : ms ? 'Live' : 'Ready'} · {modeled ? 'API model' : 'AVR clock'}
        </span>
        <select
          aria-label="Time window"
          value={windowUs}
          onChange={(e) => setWindowUs(Number(e.target.value))}
        >
          <option value="0">Auto · {time(span)}</option>
          {windows.map((w) => (
            <option key={w} value={w}>
              {time(w)}
            </option>
          ))}
        </select>
      </div>
      {logic && (
        <div className="decodeRow">
          <select
            aria-label="Decode protocol"
            value={decoder}
            onChange={(e) => protocol(e.target.value as Protocol | '')}
          >
            <option value="">Decode signals</option>
            <option>I²C</option>
            <option>SPI</option>
            <option>UART</option>
          </select>
          {decoder === 'UART' ? (
            <select aria-label="Baud rate" value={baud} onChange={(e) => rate(Number(e.target.value))}>
              {[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          ) : (
            decoder && <span>CH1 data · CH2 clock</span>
          )}
          {decoder && (
            <div className="decoded">
              {truncated
                ? 'Capture truncated. Choose a shorter window.'
                : words.length
                  ? words.map((w) => (
                      <span key={w.us} title={time(w.us)}>
                        {w.text}
                      </span>
                    ))
                  : 'No complete frames in this window'}
            </div>
          )}
          {decoder === 'SPI' && <small>Mode 0 · MSB first · Align capture to byte boundary</small>}
          {decoder === 'UART' && <small>CH1 · 8N1 · idle HIGH</small>}
        </div>
      )}
      {paused && maxBack > 0 && (
        <label className="scopeScrub">
          <input
            type="range"
            min={0}
            max={maxBack}
            value={maxBack - offset}
            step="any"
            aria-label="Capture position"
            onChange={(e) => setBack(maxBack - Number(e.target.value))}
          />
          {offset ? '−' + time(offset) : 'Latest'}
        </label>
      )}
      <table className="scopeStats">
        <thead>
          <tr>
            <th>Pin</th>
            <th>Frequency</th>
            <th>Duty</th>
            <th>High time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ pin, edges }, i) => {
            const stats = pulseStats(offset ? edges.filter((e) => e.us <= end) : edges, end)
            const level = levelAt(edges, end)
            return (
              <tr key={i}>
                <th>{pin}</th>
                <td>{stats ? frequency(stats.hz) : level === null ? '—' : level ? 'HIGH' : 'LOW'}</td>
                <td>{stats ? +stats.duty.toFixed(2) + '%' : '—'}</td>
                <td>{stats ? time(stats.high) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        {truncated
          ? 'Buffer limit reached. Only the latest edges are available.'
          : !ms
            ? 'Choose a GPIO and run the sketch to inspect pulses.'
            : paused
              ? maxBack > 0
                ? 'Drag the timeline to inspect earlier edges.'
                : 'Select a shorter window to review the paused trace.'
              : 'Last complete cycle · Pause to inspect the trace.'}
      </p>
    </div>
  )
}
