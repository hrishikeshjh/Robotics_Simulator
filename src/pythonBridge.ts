import type { Hardware } from './compat.ts'
export function pythonBridge(
  port: MessagePort,
  hw: Hardware,
  code: string,
  paused: () => boolean,
  emit: (frame: unknown) => void,
) {
  function inputs() {
    return Array.from({ length: 40 }, (_, pin) => [hw.sense(2, pin, 0), hw.sense(1, pin, 0)])
  }
  let busy = false
  port.onmessage = async ({ data }) => {
    if (busy) return
    busy = true
    try {
      if (typeof data?.error === 'string') throw Error(data.error.slice(0, 4096))
      if (data?.finished) {
        emit({ finished: true })
        return
      }
      if (
        !Array.isArray(data?.changes) ||
        data.changes.length > 2048 ||
        typeof data.serial !== 'string' ||
        !Number.isFinite(data.ms) ||
        data.ms < 0 ||
        data.ms > 3600000
      )
        throw Error('Invalid MicroPython frame')
      for (const entry of data.changes) {
        if (!Array.isArray(entry) || entry.length !== 3 || !entry.every(Number.isFinite))
          throw Error('Invalid GPIO operation')
        const [kind, pin, value] = entry
        if (!Number.isInteger(pin) || ![0, 1, 2].includes(kind) || value < 0 || value > 255)
          throw Error('Invalid GPIO write')
        hw.drive(kind, pin, value)
      }
      let time = Math.max(1000, Math.round(data.ms * 1000)),
        serial = data.serial.slice(0, 16000)
      while (time > 0) {
        while (paused() && hw.us >= hw.stepUntil) await new Promise((r) => setTimeout(r, 10))
        const dt = Math.min(time, 20000, paused() ? hw.stepUntil - hw.us : Infinity)
        hw.advance(dt)
        time -= dt
        emit({
          ms: hw.us / 1000,
          pins: hw.pins,
          modes: hw.modes,
          signals: hw.capture.flush(),
          serial,
          motion: hw.motion,
          rpm: hw.velocities,
          rover: hw.rover,
        })
        serial = ''
        await new Promise((r) => setTimeout(r, dt / 1000))
      }
      port.postMessage({ pins: inputs() })
    } catch (e) {
      emit({ error: (e as Error).message })
    } finally {
      busy = false
    }
  }
  port.postMessage({ code, pins: inputs() })
}
