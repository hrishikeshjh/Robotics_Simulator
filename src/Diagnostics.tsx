import { pulseStats, type SignalHistory } from './signals'
import { useEffect, useRef, useState, useMemo } from 'react'
import { X } from 'lucide-react'
import { suggest } from './assist'
import type { Circuit } from './circuit'
import type { measure } from './meter'
export function Diagnostics({
  circuit,
  code,
  meter,
  signals,
  ms,
  log,
  apply,
  locate,
  close,
}: {
  circuit: Circuit
  code: string
  signals: SignalHistory
  ms: number
  log: string
  meter: ReturnType<typeof measure>
  apply: (next: Circuit) => void
  locate: (pin: string) => void
  close: () => void
}) {
  const [answer, explain] = useState('')
  const [waiting, busy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function ask() {
    const ctrl = new AbortController()
    request.current = ctrl
    busy(true)
    const ids = [
      ...new Set([...circuit.parts.flatMap((p) => [p.a, p.b]), ...meter.faults.map((f) => f.pin)]),
    ].slice(0, 48)
    const evidence = {
      board: circuit.target ?? 'uno',
      ms,
      faults: meter.faults.slice(0, 6),
      log: log.slice(-950),
      readings: ids.map((pin) => ({
        pin,
        value: meter.describe(pin).value,
        pulse: pulseStats(signals.read(pin, ms * 1000).edges, ms * 1000),
      })),
      connections: circuit.parts.slice(0, 50).map((p) => [p.kind, p.a, p.b]),
      devices: circuit.devices?.map((d) => [d.model, d.pins]),
      blocks: circuit.blocks?.map((b) => [b.id, b.name]),
      code: code.slice(0, 3000),
    }
    try {
      const response = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(evidence).slice(0, 9500),
        signal: ctrl.signal,
      })
      explain((await response.text()).slice(0, 2400))
    } catch {
      explain('Local AI unavailable. Check your Ollama service.')
    } finally {
      busy(false)
    }
  }
  const plan = useMemo(() => suggest(circuit, code), [circuit, code])
  return (
    <div className="shade" onClick={close}>
      <section role="dialog" className="vault" onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <b>Check circuit</b>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {meter.faults.slice(0, 6).map((f, i) => (
          <p key={i}>
            {f.message} <button onClick={() => locate(f.pin)}>Locate {f.pin}</button>
          </p>
        ))}
        <b>Wiring preview</b>
        <p>
          Checks default I²C wiring, SG90 and DHT pins, and the rover’s trig, echo, irL and irR constants.
          Existing jumpers stay in place.
        </p>
        {plan.warnings.map((warning, i) => (
          <p key={i}>{warning}</p>
        ))}
        {plan.steps.length ? (
          <>
            <pre>{plan.steps.join('\n')}</pre>
            <button className="primary" onClick={() => apply(plan.circuit)}>
              Apply {plan.steps.length} changes
            </button>
          </>
        ) : (
          <p>No automatic wiring changes suggested.</p>
        )}
        <hr />
        <b>Local AI explanation</b>
        <p>
          Send a snapshot of wiring, readings, recent output and the start of the Arduino sketch to local
          Ollama. Verify AI suggestions against the probe. They cannot change your project.
        </p>
        <button onClick={ask} disabled={waiting}>
          {waiting ? 'Checking evidence…' : 'Explain with local AI'}
        </button>
        {answer && <p role="status">{answer}</p>}
      </section>
    </div>
  )
}
