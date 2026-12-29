import { useEffect, useRef } from 'react'
import type { Block } from './blocks'
import type { BusFrame } from './bus'
import type { WiringProps } from './Terminals'
import { portSpec, portWiring } from './ports'
import { boardPins } from './circuit'

export function PortPanel({
  block: b,
  bus,
  wiring,
  change,
}: {
  block: Block
  bus?: BusFrame
  wiring: WiringProps
  change: (b: Block, live: boolean) => void
}) {
  const spec = portSpec(b)
  const frame = bus?.ports?.[b.id]
  const canvas = useRef<HTMLCanvasElement>(null)
  const pixels = frame?.pixels
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext('2d')
    if (!el || !ctx) return
    ctx.clearRect(0, 0, el.width, el.height)
    if (!pixels) return
    const data = ctx.createImageData(el.width, el.height)
    pixels.forEach((c, i) => {
      const j = i * 4
      data.data[j] = c >> 16
      data.data[j + 1] = (c >> 8) & 255
      data.data[j + 2] = c & 255
      data.data[j + 3] = 255
    })
    ctx.putImageData(data, 0, 0)
  }, [pixels])
  if (!spec) return null
  const wiringStatus = portWiring(b, wiring.meter)
  const w = spec.width ?? 1,
    h = spec.height ?? 1
  const radio = spec.kind === 'radio'
  const target = wiring.circuit.target ?? 'uno'
  const pins = Object.keys(boardPins(target)).filter((p) => /^(D|IO|A)\d+$/.test(p))
  const args =
    typeof wiringStatus === 'string'
      ? null
      : wiringStatus.map((n) => pins.find((p) => wiring.meter.net(p) === n)?.replace(/^(?:IO|D)/, '') ?? '?')
  return (
    <div className="portView">
      <small>Simtronix API · {spec.lines}</small>
      <code>{args ? 'SimPort port(' + args.join(', ') + ')' : wiringStatus}</code>
      {args?.includes('?') && <small>Connect the missing signals to separate GPIO pins.</small>}
      {radio && (
        <>
          <small>Edit Note below to send a message. The received text appears here.</small>
          <button className="pressControl" onClick={() => change({ ...b, state: 1 - b.state }, true)}>
            Send to sketch
          </button>
        </>
      )}
      {(radio || spec.kind === 'text' || spec.kind === 'digits') && (
        <pre className="lcdScreen">
          {frame?.text
            ? radio
              ? frame.text
              : Array.from({ length: h }, (_, i) => frame.text!.slice(w * i, w * (i + 1))).join('\n')
            : 'Waiting for text'}
        </pre>
      )}
      {['mono', 'rgb', 'ink', 'gray', 'bar'].includes(spec.kind) &&
        (w <= 12 ? (
          <div
            role="img"
            aria-label={w + ' × ' + h + ' light display'}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(' + w + ',1fr)',
              gap: 3,
              margin: '8px 0',
              padding: 8,
              background: '#17253b',
              borderRadius: 8,
            }}
          >
            {Array.from({ length: w * h }, (_, i) => (
              <i
                key={i}
                style={{
                  borderRadius: spec.kind === 'bar' ? 2 : '50%',
                  aspectRatio: spec.kind === 'bar' ? '1/3' : '1',
                  background: '#' + (pixels?.[i] ?? 0).toString(16).padStart(6, '0'),
                }}
              />
            ))}
          </div>
        ) : (
          <canvas
            ref={canvas}
            width={w}
            height={h}
            aria-label="Simulated display"
            style={{
              display: 'block',
              maxWidth: '100%',
              maxHeight: 180,
              margin: '10px auto',
              imageRendering: 'pixelated',
              background: '#18304c',
              borderRadius: b.name.startsWith('Waveshare') ? '50%' : '4px',
            }}
          />
        ))}
      <small>
        Open Projects &amp; history → Examples and search by part name for a wired sketch. Uses Simtronix.h
        without vendor protocol emulation.
      </small>
    </div>
  )
}
