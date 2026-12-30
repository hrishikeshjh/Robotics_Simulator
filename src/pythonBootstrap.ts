// Shared verbatim with the production CSP hash. Keep the worker isolated in its sandbox.
export const pythonBootstrap = `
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
 `
