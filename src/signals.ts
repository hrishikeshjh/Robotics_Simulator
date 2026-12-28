// Times are absolute simulated microseconds. null marks a released pin, never a logic low.
export type Level = 0 | 1 | null
export type Edge = { us: number; level: Level }
export type Packet = Record<string, { edges: Edge[]; truncated: boolean }>
// A 16×2 LCD refresh can produce over 3,000 I²C clock transitions in one update.
export const FRAME_LIMIT = 4096
export const HISTORY_LIMIT = 16384
export const HISTORY_US = 5_000_000

// One bounded circular queue per pin. A busy pin cannot starve a slower channel.
export class EdgeCapture {
  private levels = new Map<string, Level>()
  private pending = new Map<string, { data: Edge[]; writes: number }>()
  record(pin: string, us: number, level: Level) {
    if (this.levels.get(pin) === level) return
    this.levels.set(pin, level)
    let queue = this.pending.get(pin)
    if (!queue) {
      queue = { data: [], writes: 0 }
      this.pending.set(pin, queue)
    }
    const last = queue.data[(queue.writes - 1) % FRAME_LIMIT]
    if (last?.us === us) last.level = level
    else queue.data[queue.writes++ % FRAME_LIMIT] = { us, level }
  }
  flush(): Packet {
    const packet: Packet = {}
    for (const [pin, { data, writes }] of this.pending) {
      const next = writes % FRAME_LIMIT
      const truncated = writes > FRAME_LIMIT
      packet[pin] = { edges: truncated ? data.slice(next).concat(data.slice(0, next)) : data, truncated }
    }
    this.pending.clear()
    return packet
  }
}

export class SignalHistory {
  private channels = new Map<string, Edge[]>()
  private gaps = new Map<string, number>()
  clear() {
    this.channels.clear()
    this.gaps.clear()
  }
  append(packet: Packet, now: number) {
    for (const [pin, { edges, truncated }] of Object.entries(packet)) {
      const channel = this.channels.get(pin) ?? []
      if (truncated) {
        // Never draw a continuous pulse through a gap in the worker data.
        channel.length = 0
        this.gaps.set(pin, edges[0]?.us ?? now)
      }
      for (const edge of edges) {
        const last = channel.at(-1)
        if (last?.us === edge.us) channel.pop()
        if (channel.at(-1)?.level !== edge.level) channel.push(edge)
      }
      this.channels.set(pin, channel)
    }
    for (const [pin, channel] of this.channels) {
      // Keep one state before the window, including a DC level held indefinitely.
      let trim = 0
      while (trim + 1 < channel.length && channel[trim + 1].us <= now - HISTORY_US) trim++
      if (channel.length - trim > HISTORY_LIMIT) {
        trim = channel.length - HISTORY_LIMIT
        this.gaps.set(pin, channel[trim].us)
      }
      if (trim) channel.splice(0, trim)
    }
  }
  read(pin: string, now: number) {
    return {
      edges: this.channels.get(pin) ?? [],
      availableFrom: this.gaps.get(pin) ?? -Infinity,
      clipped: (this.gaps.get(pin) ?? -Infinity) > now - HISTORY_US,
    }
  }
}

export function pulseStats(edges: Edge[], now: number) {
  for (let i = edges.length - 1; i >= 2; i--) {
    const a = edges[i - 2],
      b = edges[i - 1],
      c = edges[i]
    if (c.level === null || b.level === null || a.level === null) break
    if (a.level !== 1 || b.level !== 0 || c.level !== 1) continue
    const period = c.us - a.us
    const high = b.us - a.us
    if (period <= 0 || high <= 0 || high >= period || now - c.us > 2 * period || a.us < now - HISTORY_US)
      break
    return { period, high, duty: (high * 100) / period, hz: 1e6 / period, rise: c.us }
  }
}

export function levelAt(edges: Edge[], time: number) {
  let lo = 0,
    hi = edges.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (edges[mid].us <= time) lo = mid + 1
    else hi = mid
  }
  return edges[lo - 1]?.level ?? null
}

// The API runtime advances in large delay chunks. Generate intervening edges
// at the oscillator's own clock, retaining phase across repeated writes.
export class PulseGenerator {
  private channels = new Map<string, { start: number; period: number; high: number }>()
  private capture: EdgeCapture
  constructor(capture: EdgeCapture) {
    this.capture = capture
  }
  stop(pin: string) {
    this.channels.delete(pin)
  }
  set(pin: string, now: number, period: number, high: number) {
    let channel = this.channels.get(pin)
    if (!channel || channel.period !== period) {
      channel = { start: now, period, high }
      this.channels.set(pin, channel)
    }
    channel.high = high
    this.capture.record(pin, now, (now - channel.start) % period < high ? 1 : 0)
  }
  advance(from: number, to: number) {
    for (const [pin, { start, period, high }] of this.channels) {
      if (high <= 0 || high >= period) continue
      const first = start + Math.floor((from - start) / period) * period
      for (let rise = first; rise <= to; rise += period) {
        if (rise > from) this.capture.record(pin, rise, 1)
        const fall = rise + high
        if (fall > from && fall <= to) this.capture.record(pin, fall, 0)
      }
    }
  }
}
