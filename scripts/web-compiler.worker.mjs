import { compile } from '../desktop/clang.mjs'

const COMPRESSED = new Map([
  ['llvm.core.wasm', { file: 'llvm.core.wasm.bin', type: 'application/wasm' }],
  ['llvm-resources.tar', { file: 'llvm-resources.tar.bin', type: 'application/x-tar' }],
])
const CACHE_NAME = 'simtronix-clang-__TOOLCHAIN_VERSION__'
const baseFetch = globalThis.fetch.bind(globalThis)

async function fetchCachedCompressed(url, compressedFile, contentType) {
  const assetUrl = new URL('./' + compressedFile, import.meta.url).href
  let raw = null
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME)
      raw = await cache.match(assetUrl)
      if (!raw) {
        const res = await baseFetch(assetUrl)
        if (!res.ok) throw Error('Could not download compiler asset (' + res.status + ').')
        const copy = res.clone()
        void cache.put(assetUrl, copy).catch(() => {})
        raw = res
      }
    } catch {
      raw = null
    }
  }
  if (!raw) {
    raw = await baseFetch(assetUrl)
    if (!raw.ok) throw Error('Could not download compiler asset (' + res.status + ').')
  }
  if (!raw.body || typeof DecompressionStream === 'undefined')
    throw Error('This browser cannot decompress the WebAssembly C++ compiler.')
  return new Response(raw.body.pipeThrough(new DecompressionStream('gzip')), {
    status: 200,
    headers: { 'Content-Type': contentType },
  })
}

globalThis.fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const name = href.split('?')[0].split('/').pop()
  const entry = COMPRESSED.get(name)
  if (entry) return fetchCachedCompressed(href, entry.file, entry.type)
  return baseFetch(input, init)
}

let cached = null
async function load() {
  if (!cached) {
    const [{ runClang }, headersRes] = await Promise.all([
      import('./bundle.js'),
      baseFetch(new URL('./headers.json', import.meta.url)),
    ])
    if (!headersRes.ok) throw Error('Could not load simulator headers.')
    const headers = await headersRes.json()
    cached = { runClang, headers }
  }
  return cached
}

self.onmessage = async ({ data }) => {
  try {
    const { runClang, headers } = await load()
    let lastPct = -1
    const fetchProgress = ({ totalLength, doneLength }) => {
      if (!totalLength) return
      const pct = Math.min(100, Math.round((doneLength / totalLength) * 100))
      if (pct !== lastPct) {
        lastPct = pct
        self.postMessage({ progress: pct })
      }
    }
    await runClang(null, {}, { fetchProgress })
    const bytes = await compile(runClang, headers, data.board, data.source)
    self.postMessage({ bytes }, [bytes.buffer])
  } catch (e) {
    self.postMessage({ error: e?.message || 'Unable to compile the sketch.' })
  }
}
