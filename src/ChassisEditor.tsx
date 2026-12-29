import { useState } from 'react'
import { standardChassis, type Chassis, type Panel } from './chassis'
import type { Pose } from './rover'
export function ChassisEditor({
  design,
  update,
  state,
}: {
  design?: Chassis
  update: (c?: Chassis) => void
  state?: Pose
}) {
  const [index, select] = useState(0)
  const i = Math.min(index, (design?.panels.length ?? 1) - 1)
  if (!design) return state ? null : <button onClick={() => update(standardChassis())}>Design chassis</button>
  const d = design,
    p = d.panels[i]
  const patch = (v: Partial<Chassis>) => update({ ...d, ...v })
  const change = (v: Partial<Panel>) =>
    patch({ panels: d.panels.map((u, j) => (i === j ? { ...u, ...v } : u)) })
  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    set: (n: number) => void,
    step = 1,
    unit = ' cm',
  ) => (
    <label>
      {label}
      <b>
        {value}
        {unit}
      </b>
      <input
        aria-label={label}
        type="range"
        {...{ min, max, step, value }}
        onChange={(e) => set(Number(e.target.value))}
      />
    </label>
  )
  return (
    <details className="chassisEditor" open>
      <summary>Chassis · {d.panels.length} / 12 panels</summary>
      <svg viewBox="-41 -41 82 82" role="img" aria-label="Chassis viewed from above, front to the right">
        <path d="M-41 0H41M0 -41V41" stroke="#b5c5dd" strokeDasharray="1 1" strokeWidth=".3" />
        {d.panels.map((q, j) => (
          <rect
            key={j}
            x={q.x - q.length / 2}
            y={q.z - q.width / 2}
            width={q.length}
            height={q.width}
            fill={i === j ? '#2563eb' : '#91ace6'}
            stroke="#173982"
            strokeWidth=".4"
            onClick={() => select(j)}
          />
        ))}
        {[-1, 1].map((side) => (
          <rect
            key={side}
            x="-3.2"
            y={(side * d.track) / 2 - 1.5}
            width="6.4"
            height="3"
            rx=".5"
            fill="#172b45"
          />
        ))}
        <rect
          x={d.batteryX - 5}
          y={d.batteryZ - 4}
          width="10"
          height="8"
          rx=".6"
          fill="#172b45"
          opacity=".72"
        />
        <path d="M-1 -4V4L3 0Z" transform={'translate(' + d.sonarX + ' ' + d.sonarZ + ')'} fill="#ff7025" />
      </svg>
      {state && (
        <p>
          Slip {state.slip.toFixed(1)} cm/s · Contact {state.contactForce.toFixed(2)} N · Last impact{' '}
          {state.impact.toFixed(3)} N·s
        </p>
      )}
      {!state && (
        <>
          <label>
            Deck panel
            <select aria-label="Deck panel" value={i} onChange={(e) => select(Number(e.target.value))}>
              {d.panels.map((q, j) => (
                <option key={j} value={j}>
                  Panel {j + 1} · {q.length} × {q.width} cm
                </option>
              ))}
            </select>
          </label>
          <div>
            <button
              disabled={d.panels.length === 12}
              onClick={() => {
                select(d.panels.length)
                patch({ panels: [...d.panels, { x: 9, z: 0, length: 5, width: 10 }] })
              }}
            >
              Add panel
            </button>
            <button
              disabled={d.panels.length === 1}
              onClick={() => {
                select(0)
                patch({ panels: d.panels.filter((_, j) => j !== i) })
              }}
            >
              Remove panel
            </button>
          </div>
          {slider('Panel length', p.length, 2, 40, (length) => change({ length }))}
          {slider('Panel width', p.width, 2, 40, (width) => change({ width }))}
          {slider('Panel X', p.x, -20, 20, (x) => change({ x }))}
          {slider('Panel Z', p.z, -20, 20, (z) => change({ z }))}
          <details>
            <summary>Wheel drive</summary>
            {slider('Track width', d.track, 8, 40, (track) => patch({ track }))}
            {slider(
              'Gear reduction',
              d.driveRatio,
              0.25,
              3,
              (driveRatio) => patch({ driveRatio }),
              0.05,
              '×',
            )}
            {slider('Total mass', d.mass, 100, 5000, (mass) => patch({ mass }), 50, ' g')}
            {slider('Friction', d.friction, 0.05, 1.5, (friction) => patch({ friction }), 0.05, '')}
            {(['reverseLeft', 'reverseRight'] as const).map((key) => (
              <label key={key}>
                <input type="checkbox" checked={d[key]} onChange={() => patch({ [key]: !d[key] })} /> Reverse{' '}
                {key === 'reverseLeft' ? 'left' : 'right'} motor
              </label>
            ))}
          </details>
          <details>
            <summary>Component mounts</summary>
            {slider('Sonar X', d.sonarX, -25, 25, (sonarX) => patch({ sonarX }))}
            {slider('Sonar Z', d.sonarZ, -20, 20, (sonarZ) => patch({ sonarZ }))}
            {slider('Battery X', d.batteryX, -20, 20, (batteryX) => patch({ batteryX }))}
            {slider('Battery Z', d.batteryZ, -20, 20, (batteryZ) => patch({ batteryZ }))}
          </details>
          <button
            onClick={() => {
              select(0)
              update()
            }}
          >
            Use stock chassis
          </button>
        </>
      )}
    </details>
  )
}
