import { machine } from './avr'
import { Hardware, runModel } from './compat'
let hw: Hardware | undefined,
  paused = false
let sim: ReturnType<typeof machine>, timer: number
function run() {
  const t = performance.now()
  postMessage(sim.step(20))
  timer = self.setTimeout(run, Math.max(0, 20 - performance.now() + t))
}
self.onmessage = ({ data }) => {
  if (data.type === 'preload') {
    machine(data.hex)
    postMessage('ready')
    return
  }
  if (data.type === 'model') {
    hw = new Hardware(data.target, data.devices,data.circuit)
    runModel(
      data.binary,
      hw,
      () => paused,
      (payload) => postMessage(payload),
    ).catch((error) => postMessage({ error: error.message }))
    return
  }
  if (data.type === 'circuit') {
    hw?.setCircuit(data.circuit)
    return
  }
  if (hw) {
    if (data.type === 'devices') hw.devices = data.devices
    if (data.type === 'serial') hw.rx.push(...new TextEncoder().encode(data.text + '\n'))
    if (data.type === 'pause' || data.type === 'resume') paused = data.type === 'pause'
    return
  }
  if (data.type === 'serial') return sim.send(data.text)
  clearTimeout(timer)
  if (data.type === 'start') sim = machine(data.hex)
  if (data.type !== 'pause') run()
}
