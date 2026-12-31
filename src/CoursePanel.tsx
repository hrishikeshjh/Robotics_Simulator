import { ChassisEditor } from './ChassisEditor'
import { defaultPack, packVoltage, roverSource, type Pack } from './pack'
import { useEffect, useState } from 'react'
import { Cable, SlidersHorizontal, Power, Undo2, MapPin, Route, RotateCcw } from 'lucide-react'
import { gpio } from './hardware'
import type { Circuit } from './circuit'
import type { Engine } from './scene'
import type { WorldView } from './world'
import { course, timedCourse, pose, sampleWorld, type Course, type Pose } from './rover'
import './course.css'

export function CoursePanel({
  engine,
  circuit,
  state,
  change,
  exit,
  reset,
}: {
  engine: Engine
  circuit: Circuit
  state?: Pose
  change: (c: Circuit) => void
  exit: () => void
  reset: () => void
}) {
  const c = circuit.course!
  const servos = circuit.devices?.filter((d) => d.model === 'SG90') ?? []
  const mounts = {
    ...c,
    rampHeight: c.rampHeight ?? 0,
    rampX: c.rampX ?? 0,
    sonarAngle: c.sonarAngle ?? 0,
    sonarWidth: c.sonarWidth ?? 0,
    spacing: c.spacing ?? 3.6,
  }
  const s = state ?? sampleWorld(pose(c), c)
  const [camera, view] = useState<WorldView['camera']>('Arena')
  const [edit, tool] = useState(''),
    [settings, configure] = useState(false)
  const voltage = packVoltage(circuit, s)
  const packControl = (key: keyof Pack, name: string, unit: string, min: number, max: number, step: number) =>
    c.pack && (
      <label>
        {name}
        <b>
          {c.pack[key]} {unit}
        </b>
        <input
          type="range"
          aria-label={name}
          value={c.pack[key]}
          min={min}
          max={max}
          step={step}
          onChange={(e) => update({ pack: { ...c.pack!, [key]: Number(e.target.value) } })}
        />
      </label>
    )
  const rocker = circuit.blocks?.find((b) => b.id === 'U2' && b.name.startsWith('3-Pin Illuminated'))
  useEffect(() => {
    engine.world({ pose: s, course: c, camera })
  }, [s, c, camera, engine])
  useEffect(() => () => engine.world(), [engine])
  function update(patch: Partial<Course>) {
    change({ ...circuit, course: { ...c, ...patch } })
  }
  function draw(mode: string) {
    tool(edit === mode ? '' : mode)
    if (edit !== mode) {
      view('Top')
      configure(false)
    }
  }
  const range = (
    key:
      | 'wall'
      | 'drag'
      | 'grip'
      | 'radius'
      | 'offset'
      | 'spacing'
      | 'sonarWidth'
      | 'sonarAngle'
      | 'rampHeight'
      | 'rampX',
    label: string,
    min: number,
    max: number,
    unit: string,
    step = 1,
  ) => (
    <label>
      {label}
      <b>{key === 'wall' && c.wall >= 110 ? 'Off' : mounts[key] + unit}</b>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={mounts[key]}
        onChange={(e) => update({ [key]: Number(e.target.value) })}
      />
    </label>
  )
  return (
    <div className="coursePanel">
      <div
        className={'courseCanvas ' + (edit ? 'drawing' : '')}
        aria-label="Rover arena"
        onPointerDown={(e) => {
          if (!edit) return
          const rect = e.currentTarget.getBoundingClientRect()
          const point = engine.pick(
            (e.clientX - rect.left) / rect.width,
            (e.clientY - rect.top) / rect.height,
          )
          if (!point) return
          if (edit === 'line' && c.line.length < 200) update({ line: [...c.line, point] })
          if (edit === 'box' && c.obstacles.length < 24) update({ obstacles: [...c.obstacles, point] })
        }}
      />
      <div className="courseBar">
        <button onClick={exit}>
          <Cable />
          Circuit
        </button>
        <select
          aria-label="Course camera"
          value={camera}
          onChange={(e) => view(e.target.value as WorldView['camera'])}
        >
          <option>Arena</option>
          <option>Follow</option>
          <option>Top</option>
        </select>
        <button title="Draw track" aria-pressed={edit === 'line'} onClick={() => draw('line')}>
          <Route />
        </button>
        <button title="Place obstacle" aria-pressed={edit === 'box'} onClick={() => draw('box')}>
          <MapPin />
        </button>
        <button
          title="Course settings"
          aria-pressed={settings}
          onClick={() => {
            tool('')
            configure(!settings)
          }}
        >
          <SlidersHorizontal />
        </button>
        <button title="Reset rover" onClick={reset}>
          <RotateCcw />
        </button>
        {rocker && (
          <button
            title="Motor power"
            aria-label="Motor power"
            aria-pressed={!!rocker.state}
            onClick={() =>
              change({
                ...circuit,
                blocks: circuit.blocks!.map((b) => (b === rocker ? { ...b, state: 1 - b.state } : b)),
              })
            }
          >
            <Power />
            <span>{rocker.state ? 'Power on' : 'Power off'}</span>
          </button>
        )}
      </div>
      {s.laps > 0 && !settings && !edit && (
        <div className="courseEdit finishResult" role="status">
          {s.cleanFinish ? 'Clean finish' : 'Finish'} · {s.finish.toFixed(2)} s · Run {s.laps}
        </div>
      )}
      {edit && (
        <div className="courseEdit">
          {edit === 'line' ? 'Tap to extend track' : 'Tap to place a block'}
          <button
            title="Undo last point"
            onClick={() =>
              edit === 'line'
                ? update({ line: c.line.slice(0, -1) })
                : update({ obstacles: c.obstacles.slice(0, -1) })
            }
          >
            <Undo2 />
          </button>
          <button onClick={() => (edit === 'line' ? update({ line: [] }) : update({ obstacles: [] }))}>
            Clear
          </button>
          <button onClick={() => tool('')}>Done</button>
        </div>
      )}
      {settings && (
        <div className="courseSettings">
          <strong>Course settings</strong>
          <ChassisEditor
            circuit={circuit}
            design={c.chassis}
            state={state}
            update={(chassis) => update({ chassis })}
          />
          <span>
            Reach the green marker without hitting a wall or losing the line. The timed course replaces the
            current track and removes the wall.
          </span>
          {!state && (
            <button
              onClick={() => {
                change({ ...circuit, course: timedCourse() })
                configure(false)
              }}
            >
              Load timed course
            </button>
          )}
          <span>
            Finishes {s.laps} · {s.finish ? s.finish.toFixed(2) + ' s' : 'No finish yet'}
          </span>
          {!state &&
            ['Start X', 'Start Z', 'Heading'].map((name, i) => {
              const start = c.start ?? [-80, 0, 0]
              const limit = [100, 65, 180][i]
              return (
                <label key={name}>
                  {name}
                  <b>
                    {start[i]}
                    {i === 2 ? '°' : ' cm'}
                  </b>
                  <input
                    type="range"
                    min={-limit}
                    max={limit}
                    value={start[i]}
                    aria-label={name}
                    onChange={(e) => {
                      const next: [number, number, number] = [...start]
                      next[i] = Number(e.target.value)
                      update({ start: next })
                    }}
                  />
                </label>
              )
            })}
          {roverSource(circuit) && (
            <div className="packControls">
              <label>
                <input
                  type="checkbox"
                  disabled={!!state}
                  checked={!!c.pack}
                  onChange={(e) => update({ pack: e.target.checked ? defaultPack() : undefined })}
                />{' '}
                Model battery sag
              </label>
              {c.pack && (
                <>
                  <output aria-label="Pack readings">
                    {voltage?.toFixed(2)} V · {s.amps.toFixed(2)} A · {s.charge.toFixed(2)}%
                  </output>
                  {packControl('resistance', 'Internal resistance', 'Ω', 0, 2, 0.05)}
                  {!state && packControl('capacity', 'Capacity', 'mAh', 10, 5000, 10)}
                  {!state && packControl('initial', 'Starting charge', '%', 0, 100, 1)}
                  <small>
                    Estimates U1 motor load only. Stop to change the starting charge and capacity.
                  </small>
                </>
              )}
              {state && !c.pack && <small>Stop to enable battery sag.</small>}
            </div>
          )}
          {range('wall', 'Wall position', -40, 110, ' cm')}
          {range('rampHeight', 'Ramp height', 0, 6, ' cm', 0.5)}
          {!!c.rampHeight && range('rampX', 'Ramp position', -72, 72, ' cm')}
          {range('drag', 'Left wheel drag', 0, 90, '%')}
          {range('grip', 'Traction', 10, 100, '%')}
          {range('radius', 'Wheel radius', 2, 5, ' cm', 0.1)}
          {servos.length > 0 && (
            <label>
              Sonar mount
              <select
                aria-label="Sonar mount"
                value={c.sonarServo ?? ''}
                onChange={(e) => update({ sonarServo: e.target.value || undefined })}
              >
                <option value="">Fixed</option>
                {servos.map((d) => (
                  <option key={d.id} value={d.id}>
                    SG90 · {gpio(d.pins[0], circuit.target ?? 'uno')} · {d.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {range('sonarAngle', c.sonarServo ? 'Sonar trim' : 'Sonar angle', -90, 90, '°')}
          {range('sonarWidth', 'Sonar beam width', 0, 30, '°')}
          <span>
            {c.manual
              ? 'Manual readings override the course.'
              : mounts.sonarWidth
                ? 'The orange line marks the nearest echo inside the shaded beam.'
                : 'A single ray measures straight ahead. Widen it to detect objects off center.'}
          </span>
          {range('spacing', 'IR sensor spacing', 1, 10, ' cm', 0.1)}
          {range('offset', 'IR distance from axle', 4, 12, ' cm')}
          <label>
            <input
              type="checkbox"
              checked={c.manual}
              onChange={(e) => update({ manual: e.target.checked })}
            />
            Use manual sensor inputs
          </label>
          <button
            onClick={() => {
              reset()
              change({ ...circuit, course: course() })
            }}
          >
            Restore default course
          </button>
        </div>
      )}
      <div className="telemetry">
        {[
          [
            c.sonarServo || s.pan || mounts.sonarAngle
              ? 'Sonar · ' + Math.round(s.pan + mounts.sonarAngle) + '°'
              : 'Sonar',
            c.manual ? 'Manual' : Math.round(s.range) + ' cm',
          ],
          ['Line L / R', c.manual ? 'Manual' : s.ir.join(' / ')],
          ['RPM L / R', Math.round(s.left) + ' / ' + Math.round(s.right)],
          ['Ticks L / R', s.ticks.join(' / ')],
          ['Travel', Math.round(s.travel) + ' cm'],
          ['Hits / exits', s.hits + ' / ' + s.departures],
          ['Load', s.amps.toFixed(2) + ' A'],
          [c.pack && voltage != null ? voltage.toFixed(2) + ' V' : 'Pack', s.charge.toFixed(2) + '%'],
        ].map(([name, value]) => (
          <div key={name}>
            {name}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}
