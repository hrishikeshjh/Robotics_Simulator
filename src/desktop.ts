import { cloudOrigin } from './cloudOrigin'

export const desktop = import.meta.env.MODE === 'desktop'
export const webHosted =
  !desktop &&
  typeof location !== 'undefined' &&
  (location.origin === cloudOrigin ||
    import.meta.env.VITE_WASM_COMPILER === '1' ||
    (import.meta.env.PROD && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)))
export const browserCompiler = desktop || webHosted

// The compiler runs on a separate sandboxed worker thread with an in-memory filesystem.
export async function buildModel(
  board: string,
  source: string,
  signal: AbortSignal,
  onProgress?: (percent: number) => void,
): Promise<string> {
  signal.throwIfAborted()
  const worker = new Worker('/toolchain/compiler.worker.mjs', { type: 'module' })
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => fail('Simulation compiler timed out.'), 180000)
    function stop() {
      clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    function fail(message: string) {
      stop()
      reject(Error(message))
    }
    function cancel() {
      stop()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => fail('Could not load the WebAssembly C++ compiler.')
    worker.onmessage = ({ data }) => {
      if (typeof data.progress === 'number') {
        onProgress?.(data.progress)
        return
      }
      if (data.error) return fail(data.error)
      stop()
      let result = ''
      for (let i = 0; i < data.bytes.length; i += 8192)
        result += String.fromCharCode(...data.bytes.subarray(i, i + 8192))
      resolve(btoa(result))
    }
    worker.postMessage({ board, source })
  })
}
