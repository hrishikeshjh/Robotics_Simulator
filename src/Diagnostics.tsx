import { useMemo } from 'react'
import { X } from 'lucide-react'
import { suggest } from './assist'
import type { Circuit } from './circuit'
import type { measure } from './meter'
export function Diagnostics({
  circuit,
  code,
  meter,
  apply,
  locate,
  close,
}: {
  circuit: Circuit
  code: string
  meter: ReturnType<typeof measure>
  apply: (next: Circuit) => void
  locate: (pin: string) => void
  close: () => void
}) {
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
          Checks default I²C wiring and literal SG90 and DHT pin assignments. Existing jumpers stay in place.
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
      </section>
    </div>
  )
}
