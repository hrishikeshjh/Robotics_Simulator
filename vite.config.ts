import { profileKeys, previewOnly } from './src/controllers.ts'
import { diagnose } from './server/diagnose.ts'
import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { catalog, dependencies } from './src/hardware.ts'
import { createAuthRoutes } from './server/auth.ts'
const root = fileURLToPath(new URL('.', import.meta.url))
const home = join(root, '.flux'),
  dir = join(home, 'libraries')
async function installed() {
  await mkdir(dir, { recursive: true })
  const names: Record<string, string> = {}
  for (const file of await readdir(dir)) {
    const meta = await readFile(join(dir, file, 'library.properties'), 'utf8').catch(() => '')
    const name = meta.match(/^name=(.*)$/m)?.[1].trim()
    if (name && catalog.some((l) => l.name === name))
      names[name] = meta.match(/^version=(.*)$/m)?.[1].trim() || 'unknown'
  }
  return names
}
let diagnosing = false
let busy = false
function compiler(server: ViteDevServer | PreviewServer) {
  const auth = createAuthRoutes(
    loadEnv(server.config.mode, root, ['BETTER_AUTH_', 'GOOGLE_CLIENT_', 'GITHUB_CLIENT_']),
  )
  server.middlewares.use(auth.middleware)
  server.httpServer?.once('close', () => {
    void auth.close().catch(() => {})
  })
  server.middlewares.use('/api', async (req, res) => {
    const reply = (code: number, body: string) => {
      res.writeHead(code, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
      res.end(body)
    }
    const [route, query] = req.url!.split('?'),
      params = new URLSearchParams(query)
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'text/plain' ||
      !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin || '') ||
      new URL(req.headers.origin!).host !== req.headers.host
    )
      return reply(403, 'Use the local editor.')
    let code = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      code += chunk
      if (code.length > 32000) return reply(413, 'Sketch exceeds 32,000 characters.')
    }
    if (route === '/diagnose') {
      if (diagnosing) return reply(429, 'A local diagnosis is in progress.')
      diagnosing = true
      const abort = new AbortController()
      res.once('close', () => abort.abort())
      try {
        return reply(200, await diagnose(code, AbortSignal.any([abort.signal, AbortSignal.timeout(60000)])))
      } catch {
        return reply(503, 'Local AI is unavailable. Check Ollama and llama3.2:3b. Wiring checks still work.')
      } finally {
        diagnosing = false
      }
    }
    if (route === '/libraries') return reply(200, JSON.stringify(await installed()))
    if (busy) return reply(429, 'Compiler in use. Try again shortly.')
    busy = true
    try {
      if (route === '/install') {
        const names = dependencies(code.split('\n'))
        if (!names.length) return reply(400, 'Unknown library.')
        const have = await installed()
        const packages = names
          .filter((n) => !have[n])
          .map((n) => n + '@' + catalog.find((lib) => lib.name === n)!.version)
        if (packages.length)
          await promisify(execFile)(
            'arduino-cli',
            ['lib', 'install', '--no-deps', '--no-overwrite', ...packages],
            { timeout: 100000, env: { ...process.env, ARDUINO_DIRECTORIES_USER: home } },
          )
        const after = await installed()
        if (names.some((n) => !after[n]))
          throw Error('Installation incomplete. Check the local Arduino library index.')
        return reply(200, JSON.stringify(after))
      }
      if (route !== '/compile') return reply(404, 'Unknown operation.')
      const key = params.get('board')
      const target = profileKeys.find((p) => p === key) ?? (key === 'esp32' ? 'esp32' : 'uno')
      const sim = params.get('mode') === 'simulate'
      if (!sim && target !== 'esp32' && target !== 'uno' && previewOnly(target))
        return reply(422, 'This preview supports simulation only.')
      const result = await new Promise<string>((resolve, reject) => {
        const task = execFile(
          'bash',
          [
            sim ? 'simulator/simulate.sh' : 'compile.sh',
            sim
              ? target.toUpperCase()
              : target === 'devkit'
                ? 'esp32'
                : target === 'placeduno'
                  ? 'uno'
                  : target,
          ],
          { cwd: root, timeout: 150000, maxBuffer: 1e6 },
          (err, out, log) => {
            if (err) reject(Error(log.slice(0, 3000) || 'Build failed. Check your board core and compiler.'))
            else resolve(out)
          },
        )
        task.stdin!.on('error', () => {}).end(code)
      })
      return reply(200, result)
    } catch (error) {
      reply(422, (error as Error).message.slice(0, 3000))
    } finally {
      busy = false
    }
  })
}
export default defineConfig({
  optimizeDeps: { include: ['avr8js'] },
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  plugins: [react(), { name: 'local-compiler', configureServer: compiler, configurePreviewServer: compiler }],
  server: { watch: { ignored: ['**/.flux/**'] } },
  build: { chunkSizeWarningLimit: 1600 },
})
