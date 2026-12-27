import { EdgeCapture, PulseGenerator } from './signals.ts'
import type { PinModes } from './circuit.ts'
import { gpio, isMQ, isDHT, isSwitch, type Device, type Target, type Motion } from './hardware.ts'

// The sketch executes in a separate worker. JSPI suspends the C++ stack for Arduino delays.
export class Hardware {
  devices: Device[]
  target: Target
  pins: Motion = {}
  modes: PinModes = {}
  capture = new EdgeCapture()
  private generator = new PulseGenerator(this.capture)
  motion: Motion = {}
  serial = ''
  rx: number[] = []
  us = 0
  triggers: Motion = {}
  pulses: Motion = {}
  targets: Motion = {}
  velocities: Motion = {}
  constructor(t: Target, devices: Device[]) {
    this.target = t
    this.devices = devices
  }
  drive = (kind: number, pin: number, value: number) => {
    const esp = this.target === 'esp32'
    if (
      pin < 0 ||
      pin > (esp ? 39 : 19) ||
      (esp && [6, 7, 8, 9, 10, 11, 20, 24, 28, 29, 30, 31, 37, 38].includes(pin))
    )
      throw Error('Unavailable GPIO ' + pin)
    if (esp && pin >= 34 && (kind !== 0 || value === 2)) throw Error('GPIO ' + pin + ' is input only.')
    const id = gpio(pin, this.target),
      high = esp ? 3.3 : 5
    if (kind === 0 || kind === 1) this.generator.stop(id)
    if (kind === 0) {
      this.modes[id] = value === 2 ? 'Output' : value === 3 ? 'Pull-up' : 'Input'
      if (value !== 2) delete this.pins[id]
      else this.pins[id] ??= 0
      this.capture.record(id, this.us, value !== 2 ? null : this.pins[id] ? 1 : 0)
      return
    }
    const duty = kind === 2 ? Math.max(0, Math.min(1, value / 255)) : value
    if (kind === 1 || kind === 2) {
      this.modes[id] = kind === 1 ? 'Output' : 'PWM'
      this.pins[id] = high * duty
      if (kind === 1) this.capture.record(id, this.us, value ? 1 : 0)
      else {
        const period = esp ? 1000 : pin === 5 || pin === 6 ? 1024 : 2040
        this.generator.set(id, this.us, period, period * duty)
      }
    }
    if (kind === 5) {
      this.modes[id] = 'Servo'
      delete this.pins[id]
      this.generator.set(id, this.us, 20000, value)
    }
    for (const d of this.devices) {
      if (d.pins[0] !== pin) continue
      if (d.model === 'HC-SR04' && kind === 1) {
        if (value) this.triggers[pin] = this.us
        else if (pin in this.triggers) {
          if (this.us - this.triggers[pin] >= 10) this.pulses[d.pins[1]] = this.us
          delete this.triggers[pin]
        }
      }
      if (d.model === 'SG90' && kind === 3) this.targets[d.id] = value
      if (d.model === '28BYJ-48' && kind === 4) this.motion[d.id] = (this.motion[d.id] || 0) + value
    }
  }
  sense = (kind: number, pin: number, arg: number) => {
    if (kind === 1 && this.target === 'uno' && pin >= 0 && pin <= 5) pin += 14
    if (kind === 8) return this.rx.length
    if (kind === 9) return this.rx.shift() ?? -1
    const d = this.devices.find((x) => x.pins[kind === 3 ? 1 : 0] === pin)
    if (kind === 2) {
      const button = this.devices.find(
        (d) => (isSwitch(d.model) && d.pins[0] === pin) || (d.model === 'Joystick' && d.pins[2] === pin),
      )
      if (button) return button.pressed ? 0 : 1
      if (d?.model === 'IR line sensor') return d.value < 50 ? 0 : 1
      return this.pins[gpio(pin, this.target)] ? 1 : 0
    }
    if (kind === 3) {
      if (!d || !arg || d.model !== 'HC-SR04' || !(pin in this.pulses) || this.us - this.pulses[pin] > 30000)
        return 0
      delete this.pulses[pin]
      return Math.round(58 * d.value)
    }
    if (kind === 1) {
      const esp = this.target === 'esp32'
      const max = esp ? 4095 : 1023
      const stick = this.devices.find((d) => d.model === 'Joystick' && d.pins[1] === pin)
      if (stick) return Math.round((max * (stick.axisY ?? 50)) / 100)
      if (d && ['Joystick', 'Potentiometer', 'Photoresistor'].includes(d.model))
        return Math.round((max * d.value) / 100)
      const level = !d
        ? 0
        : d.model === 'LM35'
          ? (d.value * 0.01) / (esp ? 3.3 : 5)
          : isMQ(d.model)
            ? d.value / 100
            : 0
      return Math.round((esp ? 4095 : 1023) * level)
    }
    if (!d || !isDHT(d.model) || d.model !== 'DHT' + arg) return NaN
    return kind === 4 ? d.value : d.humidity
  }
  advance(dt: number) {
    for (const d of this.devices) {
      const index = d.model === 'Joystick' ? 2 : isSwitch(d.model) || d.model === 'IR line sensor' ? 0 : -1
      if (index < 0) continue
      const id = gpio(d.pins[index], this.target)
      if (this.modes[id] === 'Output' || this.modes[id] === 'PWM' || this.modes[id] === 'Servo') continue
      const active = d.model === 'IR line sensor' ? d.value < 50 : !!d.pressed
      this.capture.record(id, this.us, active ? 0 : 1)
    }
    this.generator.advance(this.us, this.us + dt)
    this.us += dt
    for (const d of this.devices) {
      if (d.model === 'RGB LED') {
        const [r, g, b] = d.pins.map((pin) =>
          Math.round((255 * (this.pins[gpio(pin, this.target)] || 0)) / (this.target === 'esp32' ? 3.3 : 5)),
        )
        this.motion[d.id] = (r << 16) | (g << 8) | b
      }
      if (d.model === 'SG90') {
        const angle = this.motion[d.id] ?? 90,
          step = dt * 0.0005
        this.motion[d.id] = angle + Math.max(-step, Math.min(step, (this.targets[d.id] ?? 90) - angle))
      }
      if (d.model === 'DC motor') {
        const [p, q] = d.pins.map((pin) => this.pins[gpio(pin, this.target)] || 0)
        const rpm = (((q ? -1 : 1) * p) / (this.target === 'esp32' ? 3.3 : 5)) * 240 * (1 - d.value / 100)
        const velocity = this.velocities[d.id] ?? 0
        this.velocities[d.id] = velocity + (rpm - velocity) * (1 - Math.exp(-dt / 110000))
        this.motion[d.id] = (this.motion[d.id] || 0) + this.velocities[d.id] * dt * 0.000006
      }
    }
  }
}
export async function runModel(
  binary: string,
  hw: Hardware,
  paused: () => boolean,
  emit: (data: unknown) => void,
) {
  type JSPI = {
    Suspending: new (f: (v: number) => Promise<void>) => WebAssembly.ImportValue
    promising: (f: WebAssembly.ExportValue) => () => Promise<void>
  }
  const api = WebAssembly as unknown as JSPI
  if (!api.Suspending)
    throw Error('This mode needs WebAssembly JSPI. Open Simtronix with the WebGPU Chrome launcher.')
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  let last = 0
  const wait = async (us: number) => {
    if (!Number.isFinite(us) || us < 0) throw Error('Invalid delay.')
    while (us > 0) {
      while (paused()) await sleep(20)
      const delta = Math.min(20000, us)
      hw.advance(delta)
      us -= delta
      if (hw.us - last >= 16000) {
        const elapsed = (hw.us - last) / 1000
        last = hw.us
        emit({
          ms: last / 1000,
          pins: hw.pins,
          modes: hw.modes,
          signals: hw.capture.flush(),
          serial: hw.serial,
          motion: hw.motion,
          rpm: hw.velocities,
        })
        hw.serial = ''
        await sleep(elapsed)
      }
    }
  }
  let memory: WebAssembly.Memory
  const put = (s: string) => {
    if (hw.serial.length < 16384) hw.serial += s
  }
  const env = {
    sense: hw.sense,
    drive: hw.drive,
    clock_us: () => hw.us,
    wait_us: new api.Suspending(wait),
    number: (n: number, digits: number) => put(n.toFixed(Math.max(0, Math.min(digits, 8)))),
    message: (address: number) => {
      const bytes = new Uint8Array(memory.buffer)
      let end = address
      while (bytes[end] && end - address < 4096) end++
      put(new TextDecoder().decode(bytes.subarray(address, end)))
    },
  }
  const module = await WebAssembly.compile(Uint8Array.from(atob(binary.trim()), (s) => s.charCodeAt(0)))
  const unsupported = WebAssembly.Module.imports(module).find(
    (i) => i.module !== 'env' || !Object.hasOwn(env, i.name),
  )
  if (unsupported)
    throw Error('Unsupported simulation API: ' + unsupported.name + '. Use Verify for the board build.')
  const instance = await WebAssembly.instantiate(module, { env })
  const ex = instance.exports
  memory = ex.memory as WebAssembly.Memory
  ;(ex.__wasm_call_ctors as () => void)()
  await api.promising(ex.flux_setup)()
  const loop = api.promising(ex.flux_loop)
  while (true) {
    const start = hw.us
    await loop()
    if (hw.us === start) await wait(1000)
  }
}
