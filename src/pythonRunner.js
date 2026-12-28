// Appended to the packaged WebAssembly loader only in the isolated worker.
self.onmessage = async ({ data, ports }) => {
  const port = ports[0]
  try {
    const url = URL.createObjectURL(new Blob([data.binary], { type: 'application/wasm' }))
    let serial = '',
      changes = [],
      pins = [],
      resume
    const output = (text) => {
      if (serial.length < 16000) serial += text + '\n'
    }
    const mp = await loadMicroPython({ url, stdout: output, stderr: output })
    URL.revokeObjectURL(url)
    const sleep = (ms) =>
      new Promise((resolve) => {
        resume = resolve
        port.postMessage({ ms, serial, changes })
        changes = []
        serial = ''
      })
    mp.registerJsModule('_hw', {
      drive: (kind, pin, value) => {
        if (changes.length >= 2048) throw Error('Yield with await sleep_ms() before more writes.')
        changes.push([kind, pin, value])
        if (kind === 1) pins[pin] = [value, value * 4095]
      },
      sense: (kind, pin) => pins[pin]?.[kind] ?? 0,
      sleep,
    })
    mp.FS.writeFile('/machine.py', data.machine)
    mp.runPython('import machine, sys; sys.modules["simtronix"] = machine')
    port.onmessage = async ({ data }) => {
      pins = data.pins
      if (resume) {
        const next = resume
        resume = null
        next()
        return
      }
      try {
        await mp.runPythonAsync(data.code)
        await sleep(20)
        port.postMessage({ finished: true })
      } catch (e) {
        port.postMessage({ error: String(e) })
      }
    }
  } catch (e) {
    port.postMessage({ error: String(e) })
  }
}
