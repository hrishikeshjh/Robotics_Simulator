import { createHash } from 'node:crypto'
import { pythonBootstrap } from '../src/pythonBootstrap.ts'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { isIP } from 'node:net'
import { createAuthRoutes } from './auth.ts'
import { createCompiler } from './compiler.ts'

const bootstrapHash = createHash('sha256').update(pythonBootstrap).digest('base64')
const mime: Record<string, string> = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.json': 'application/json',
}
const pages = ['/', '/login', '/admin', '/profile']
const dist = fileURLToPath(new URL('../dist/', import.meta.url))

export async function production(env: NodeJS.ProcessEnv, directory?: string, root = dist) {
  const site = new URL(env.BETTER_AUTH_URL || '')
  if (site.href !== site.origin + '/' || site.username || site.password)
    throw Error('Set BETTER_AUTH_URL to the public origin.')
  const index = (await readFile(join(root, 'index.html'), 'utf8')).replace(
    '<html ',
    '<html data-hosted="true" ',
  )
  const auth = createAuthRoutes(env, directory)
  await auth.ready()
  const compile = createCompiler(site.origin)
  const clients = new Map<string, { hits: number; builds: number }>()
  const clear = setInterval(() => clients.clear(), 60000)
  clear.unref()
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = req.url!.split('?')[0]
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'self' 'wasm-unsafe-eval' 'sha256-" +
        bootstrapHash +
        "'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob: data:; img-src 'self' data: blob:; connect-src 'self' data: blob:",
    )
    if (req.headers.host !== site.host) {
      res.writeHead(421).end()
      return
    }
    if (path.startsWith('/api/')) {
      // Caddy overwrites this header on the loopback-only listener.
      const client = req.headers['x-simtronix-client']
      const ip = typeof client === 'string' && isIP(client) ? client : req.socket.remoteAddress || 'local'
      const counter = clients.get(ip) ?? { hits: 0, builds: 0 }
      if (
        (!clients.has(ip) && clients.size >= 20000) ||
        ++counter.hits > 180 ||
        (path === '/api/compile' && ++counter.builds > 20)
      ) {
        res.writeHead(429, { 'Retry-After': '60' }).end('Too many requests. Try again in one minute.')
        return
      }
      clients.set(ip, counter)
      req.headers['x-simtronix-client'] = ip
      if (path.startsWith('/api/auth/')) {
        if (
          req.method === 'POST' &&
          path !== '/api/auth/projects' &&
          (!req.headers['content-length'] || Number(req.headers['content-length']) > 16384)
        ) {
          res.writeHead(413).end()
          return
        }
        await auth.middleware(req, res, () => res.writeHead(404).end())
        return
      }
      await compile(req, res)
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    if (path === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ready":true}')
      return
    }
    if (pages.includes(path)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(index)
      return
    }
    const type = mime[extname(path)]
    const asset = /^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)
    if (!type || (!asset && !['/sim-cube.svg', '/simtronix.svg'].includes(path))) {
      res.writeHead(404).end()
      return
    }
    const file = join(root, path)
    const info = await stat(file).catch(() => null)
    if (!info?.isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    })
    if (req.method === 'HEAD') res.end()
    else await pipeline(createReadStream(file), res)
  }
  const server = createServer({ requestTimeout: 30000, headersTimeout: 10000 }, (req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  server.once('close', () => {
    clearInterval(clear)
    void auth.close()
  })
  return server
}
