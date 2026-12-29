import { mountOptions, resolveMounts, wheels, detach, type Joint, type Drive } from './assembly'
import type { Circuit } from './circuit'
import { useState } from 'react'
import { standardChassis, type Chassis, type Panel } from './chassis'
import type { Pose } from './rover'
export function ChassisEditor({
  circuit,
  design,
  update,
  state,
}: {
  circuit: Circuit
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
  const options = mountOptions(circuit)
  const joints = d.joints ?? []
  const mounts = resolveMounts(d, state?.angles)
  const available = options.filter((o) => !mounts.has(o.id))
  const sonar = mounts.get('sonar')
  const servo = (value: string | undefined, set: (v?: string) => void, name: string) => (
    <label>
      {name}
      <select aria-label={name} value={value ?? ''} onChange={(e) => set(e.target.value || undefined)}>
        <option value="">Fixed</option>
        {options
          .filter((o) => o.name === 'SG90')
          .map((o) => (
            <option key={o.id} value={o.id}>
              {o.id} · SG90
            </option>
          ))}
      </select>
    </label>
  )
  const drive = (patchDrive: Partial<Drive>) => patch({ drive: { ...d.drive!, ...patchDrive } })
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
        {wheels(d.drive).map(({ side, x }, n) => (
          <rect
            key={n}
            x={x - 3.2}
            y={(side * d.track) / 2 - 1.5}
            width="6.4"
            height="3"
            rx=".5"
            fill="#172b45"
          />
        ))}
        <rect
          x={(mounts.get('U1')?.x ?? d.batteryX) - 5}
          y={(mounts.get('U1')?.z ?? d.batteryZ) - 4}
          width="10"
          height="8"
          rx=".6"
          fill="#172b45"
          opacity=".72"
        />
        {[...mounts].map(([id, m]) => (
          <g key={id}>
            <title>{id}</title>
            <line x1={m.pivotX} y1={m.pivotZ} x2={m.x} y2={m.z} stroke="#ff7025" strokeWidth="1.8" />
            <circle cx={m.x} cy={m.z} r="1.5" fill="#08ac8a" />
          </g>
        ))}
        <path
          d="M-1 -4V4L3 0Z"
          transform={`translate(${sonar?.x ?? d.sonarX} ${sonar?.z ?? d.sonarZ}) rotate(${((sonar?.angle ?? 0) * 180) / Math.PI + (state?.pan ?? 0)})`}
          fill="#ff7025"
        />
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
            <label>
              Drive layout
              <select
                aria-label="Drive layout"
                value={d.drive?.kind ?? 'two'}
                onChange={(e) =>
                  patch({
                    drive:
                      e.target.value === 'two'
                        ? undefined
                        : { kind: e.target.value as Drive['kind'], wheelbase: 12, angle: 0 },
                  })
                }
              >
                <option value="two">Two-wheel differential</option>
                <option value="skid">Four-wheel skid steer</option>
                <option value="steer">Front-steered tricycle</option>
              </select>
            </label>
            {d.drive && slider('Wheelbase', d.drive.wheelbase, 5, 35, (wheelbase) => drive({ wheelbase }))}
            {d.drive?.kind === 'steer' && (
              <>
                {slider('Steering trim', d.drive.angle, -45, 45, (angle) => drive({ angle }), 1, '°')}
                {servo(d.drive.servo, (id) => drive({ servo: id }), 'Steering servo')}
                <p>Rear wheels set forward speed. Steering is limited to ±45°.</p>
              </>
            )}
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
          <details>
            <summary>Articulated mounts · {joints.length}</summary>
            <p>
              Attach a part to the axle or to an earlier arm. A servo rotates the arm about its pivot. Mounted
              sensors override stock offsets.
            </p>
            <select
              aria-label="Attach component"
              value=""
              disabled={!available.length || joints.length >= 40}
              onChange={(e) =>
                patch({
                  joints: [...joints, { id: e.target.value, x: 0, z: 0, length: 6, angle: 0, height: 5 }],
                })
              }
            >
              <option value="" disabled>
                Attach component…
              </option>
              {available.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {o.name}
                </option>
              ))}
            </select>
            {joints.map((joint, k) => {
              const set = (v: Partial<Joint>) =>
                patch({ joints: joints.map((t, i) => (i === k ? { ...t, ...v } : t)) })
              const id = joint.id
              return (
                <details key={id} open>
                  <summary>
                    {id} · {options.find((o) => o.id === id)?.name}
                  </summary>
                  <label>
                    Parent
                    <select
                      aria-label={id + ' parent'}
                      value={joint.parent ?? ''}
                      onChange={(e) => set({ parent: e.target.value || undefined })}
                    >
                      <option value="">Axle</option>
                      {joints.slice(0, k).map((t) => (
                        <option key={t.id}>{t.id}</option>
                      ))}
                    </select>
                  </label>
                  {servo(joint.servo, (servo) => set({ servo }), id + ' servo')}
                  {slider(id + ' pivot X', joint.x, -30, 30, (x) => set({ x }))}
                  {slider(id + ' pivot Z', joint.z, -30, 30, (z) => set({ z }))}
                  {slider(id + ' arm length', joint.length, 0, 30, (length) => set({ length }))}
                  {slider(id + ' trim', joint.angle, -180, 180, (angle) => set({ angle }), 1, '°')}
                  {slider(id + ' height', joint.height, 0, 25, (height) => set({ height }))}
                  <button onClick={() => patch({ joints: detach(joints, id) })}>Detach {id}</button>
                </details>
              )
            })}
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
