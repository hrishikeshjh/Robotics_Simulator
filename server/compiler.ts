import { profileKeys, previewOnly } from '../src/controllers.ts'
import { diagnose } from './diagnose.ts'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { catalog, dependencies } from '../src/hardware.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
const root = fileURLToPath(new URL('../', import.meta.url))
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
export function createCompiler(origin?: string) {
  let diagnosing = false
  let active = 0
  return async (req: IncomingMessage, res: ServerResponse) => {
    const reply = (code: number, body: string) => {
      res.writeHead(code, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
      res.end(body)
    }
    const [route, query] = req.url!.slice(4).split('?'),
      params = new URLSearchParams(query)
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'text/plain' ||
      (origin
        ? req.headers.origin !== origin
        : !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin || '')) ||
      new URL(req.headers.origin!).host !== req.headers.host
    )
      return reply(403, 'Use this site’s editor.')
    let code = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      code += chunk
      if (code.length > 32000) return reply(413, 'Sketch exceeds 32,000 characters.')
    }
    if (origin && (route === '/diagnose' || route === '/install'))
      return reply(
        403,
        'Hosted servers use preinstalled libraries. Local AI and installation are available in the desktop setup.',
      )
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
    if (active >= (origin ? 2 : 1)) return reply(429, 'Compiler in use. Try again shortly.')
    active++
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
          {
            cwd: root,
            timeout: 150000,
            maxBuffer: 1e6,
            env: { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'C.UTF-8' },
          },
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
      active--
    }
  }
}
