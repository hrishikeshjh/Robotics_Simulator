import runtime from '@micropython/micropython-webassembly-pyscript/micropython.mjs?raw'
import wasm from '@micropython/micropython-webassembly-pyscript/micropython.wasm?url'
import runner from './pythonRunner.js?raw'
import machine from '../simulator/machine.py?raw'

// MicroPython's WebAssembly port exposes JS. Run it on an opaque origin in
// its own network-restricted worker. Only the GPIO bridge receives its port.
export async function pythonPort(signal: AbortSignal) {
  const response = await fetch(wasm, { signal })
  if (!response.ok) throw Error('MicroPython firmware could not load.')
  const binary = await response.arrayBuffer()
  signal.throwIfAborted()
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.sandbox.add('allow-scripts')
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob: data:; connect-src blob: data:">
 <script>
 onmessage=({data,ports,source})=>{
  if(source!==parent||!ports[0])return
  onmessage=null
  const url='data:text/javascript;charset=utf-8,'+encodeURIComponent(data.runtime)
  const worker=new Worker(url,{type:'module'})
  const link=new MessageChannel()
  link.port1.onmessage=e=>ports[0].postMessage(e.data)
  ports[0].onmessage=e=>link.port1.postMessage(e.data)
  worker.onerror=()=>ports[0].postMessage({error:"MicroPython worker failed to load."})
  worker.postMessage({binary:data.binary,machine:data.machine},[data.binary,link.port2])
 }
 </script>`
  const channel = new MessageChannel()
  signal.addEventListener(
    'abort',
    () => {
      frame.remove()
      channel.port1.close()
    },
    { once: true },
  )
  frame.onload = () =>
    frame.contentWindow?.postMessage({ runtime: runtime + '\n' + runner, binary, machine }, '*', [
      binary,
      channel.port2,
    ])
  document.body.appendChild(frame)
  return channel.port1
}
