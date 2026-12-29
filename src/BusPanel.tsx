import { matrixName } from './matrix'
import { useEffect, useRef } from 'react'
import { chip, busStatus, type BusFrame } from './bus'
import type { Block } from './blocks'
import type { WiringProps } from './Terminals'

export function BusPanel({
  block: b,
  wiring,
  change,
  bus,
}: {
  block: Block
  wiring: WiringProps
  change: (b: Block, live: boolean) => void
  bus?: BusFrame
}) {
  const spec = chip(b)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pixels = bus?.oled[b.id]
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 128, 64)
    ctx.fillStyle = '#67e8ff'
    pixels?.forEach((byte, i) => {
      for (let j = 0; j < 8; j++)
        if (byte & (1 << j)) ctx.fillRect(i % 128, Math.floor(i / 128) * 8 + j, 1, 1)
    })
  }, [pixels])
  if (b.name === matrixName && !b.path)
    return (
      <>
        <div className="matrixDisplay" aria-label="8 by 8 LED matrix">
          {Array.from({ length: 64 }, (_, i) => (
            <i
              key={i}
              className={(bus?.matrix[b.id]?.[Math.floor(i / 8)] ?? 0) & (128 >> (i % 8)) ? 'lit' : ''}
            />
          ))}
        </div>
        <small>
          SPI mode 0 · Clock 16 bits while CS is LOW. The rising CS edge latches a register and data byte.
        </small>
      </>
    )
  if (!spec) return null
  const value = b.input ?? spec.value
  return (
    <>
      <small>
        I²C · 0x{spec.address.toString(16).toUpperCase()} ·{' '}
        {busStatus(b, wiring.meter, wiring.circuit.target ?? 'uno')}
      </small>
      {spec.label && (
        <label className="range">
          <span>
            {spec.label}
            <strong>{value}</strong>
          </span>
          <input
            aria-label={spec.label}
            type="range"
            min={spec.min}
            max={spec.max}
            value={value}
            onChange={(e) => change({ ...b, input: Number(e.target.value) }, true)}
          />
        </label>
      )}
      {(b.name === '16x2 I2C LCD' || b.name.startsWith('Adafruit 0.56')) && (
        <pre className="lcdScreen">{bus?.lcd[b.id] || 'Waiting for data'}</pre>
      )}
      {b.name.includes('OLED') && (
        <canvas aria-label="OLED pixels" className="oledScreen" ref={canvas} width={128} height={64} />
      )}
    </>
  )
}
