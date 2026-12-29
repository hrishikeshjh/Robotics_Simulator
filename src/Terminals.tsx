import { useState } from 'react'
import { Activity, Cable } from 'lucide-react'
import { boardPins, holes, type Circuit } from './circuit'
import { family, terminal, terminalName, type Block } from './blocks'
import { attached, connect } from './wires'
import type { measure } from './meter'

export type WiringProps = {
  circuit: Circuit
  meter: ReturnType<typeof measure>
  rewire: (next: Circuit) => void
  probe: (id: string) => void
}
export function Terminals({
  block: b,
  change,
  circuit,
  meter,
  rewire,
  probe,
}: WiringProps & { block: Block; change: (b: Block, live: boolean) => void }) {
  const [selected, select] = useState(0)
  const i = Math.min(selected, b.pins.length - 1)
  const pin = terminal(b, i),
    kind = family(b)
  const attachedPart = circuit.parts.find((p) => p.a === pin || p.b === pin)
  const wire = attachedPart?.kind === 'wire' ? attachedPart : undefined
  const other = wire ? (wire.a === pin ? wire.b : wire.a) : ''
  const used = attached(circuit)
  const rail = circuit.target === 'esp32' ? 3.3 : 5
  const voltage = meter.read(pin)
  const assign = (to: string) => {
    if (!to && wire) rewire({ ...circuit, parts: circuit.parts.filter((p) => p !== wire) })
    else if (to)
      rewire(
        connect(
          circuit,
          wire
            ? { kind: 'end', wire, side: wire.a === pin ? 'b' : 'a' }
            : { kind: 'new', from: pin, color: ['#217aff', '#ec2722', '#16a061', '#efac15'][i % 4] },
          to,
        ),
      )
  }
  function drive(value: number | null) {
    change({ ...b, drive: b.drive.map((v, j) => (j === i ? value : v)) }, true)
  }
  const options = (ids: string[]) =>
    ids
      .filter((id) => id !== pin && (id === other || !used.has(id)))
      .map((id) => (
        <option value={id} key={id}>
          {terminalName(id, circuit.blocks)}
        </option>
      ))
  const format = (v: ReturnType<typeof meter.read>) => (typeof v === 'number' ? v.toFixed(2) + ' V' : v)
  return (
    <section className="terminals">
      <div className="terminalHeader">
        <Cable size={16} />
        Wiring <output>{format(voltage)}</output>
      </div>
      {b.pins.length <= 16 ? (
        <div className="terminalKeys">
          {b.pins.map((name, j) => (
            <button
              key={j}
              aria-label={'Terminal ' + name}
              aria-pressed={j === i}
              className={j === i ? 'active' : ''}
              onClick={() => select(j)}
              title={name + ' · ' + format(meter.read(terminal(b, j)))}
            >
              <i className={used.has(terminal(b, j)) ? 'wired' : ''} />
              {name}
            </button>
          ))}
        </div>
      ) : (
        <label>
          Terminal
          <select value={i} onChange={(e) => select(Number(e.target.value))}>
            {b.pins.map((name, j) => (
              <option value={j} key={j}>
                {name}
                {used.has(terminal(b, j)) ? ' · Wired' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {attachedPart && !wire ? (
        <small>
          {b.pins[i]} · {attachedPart.kind} lead
        </small>
      ) : (
        <label>
          Connect {b.pins[i]} to
          <select
            aria-label={'Connect ' + b.pins[i] + ' to'}
            value={other}
            onChange={(e) => assign(e.target.value)}
          >
            <option value="">{wire ? 'Disconnect wire' : 'Choose a socket'}</option>
            <optgroup label="Controller">{options(Object.keys(boardPins(circuit.target)))}</optgroup>
            {circuit.blocks?.map((o) => (
              <optgroup key={o.id} label={o.id + ' · ' + o.name}>
                {options(o.pins.map((_, j) => terminal(o, j)))}
              </optgroup>
            ))}
            <optgroup label="Breadboard">{options(Object.keys(holes))}</optgroup>
          </select>
        </label>
      )}
      {!wire && circuit.parts.length >= 100 && <small>Remove a wire or part to free a connection.</small>}
      {kind === 'io' && circuit.controller !== b.id && (
        <>
          <div className="driveModes">
            {([null, 0, rail] as const).map((v, j) => (
              <button
                key={j}
                onClick={() => drive(v)}
                className={b.drive[i] === v ? 'active' : ''}
                aria-pressed={b.drive[i] === v}
              >
                {['Monitor', 'LOW', 'HIGH'][j]}
              </button>
            ))}
          </div>
          <label className="range">
            <span>
              Drive {b.pins[i]}
              <strong>{b.drive[i] === null ? 'Off' : b.drive[i].toFixed(2) + ' V'}</strong>
            </span>
            <input
              type="range"
              aria-label={'Drive ' + b.pins[i] + ' voltage'}
              min={0}
              max={rail}
              step={0.01}
              value={b.drive[i] ?? 0}
              onChange={(e) => drive(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <button className="testTerminal" onClick={() => probe(pin)}>
        <Activity />
        Trace {b.pins[i]}
      </button>
    </section>
  )
}
