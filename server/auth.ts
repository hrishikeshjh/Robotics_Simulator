import { projectStore } from './projects.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect } from 'vite'

type Environment = Record<string, string | undefined>
const providers = ['google', 'github'] as const

// The database lives outside the Vite root. Guest-only launches open no database.
async function openAuth(env: Environment, baseURL: string, dir: string) {
  const [{ betterAuth }, { getMigrations }, { fromNodeHeaders, toNodeHandler }, { DatabaseSync }] =
    await Promise.all([
      import('better-auth'),
      import('better-auth/db/migration'),
      import('better-auth/node'),
      import('node:sqlite'),
    ])
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const database = new DatabaseSync(join(dir, 'accounts.sqlite'))
  try {
    const credentials = (id: string) => {
      const clientId = env[id + '_CLIENT_ID']
      const clientSecret = env[id + '_CLIENT_SECRET']
      return clientId && clientSecret ? { clientId, clientSecret } : undefined
    }
    const auth = betterAuth({
      baseURL,
      secret: env.BETTER_AUTH_SECRET,
      database,
      socialProviders: { google: credentials('GOOGLE'), github: credentials('GITHUB') },
      account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
      session: { expiresIn: 7 * 24 * 3600, disableSessionRefresh: true },
      advanced: { ipAddress: { ipAddressHeaders: ['x-simulator-ip'] } },
      telemetry: { enabled: false },
      onAPIError: { errorURL: baseURL + '/?signin=failed' },
    })
    const { runMigrations } = await getMigrations(auth.options)
    await runMigrations()
    const projects = projectStore(database)
    return {
      handle: toNodeHandler(auth),
      async project(req: IncomingMessage, input: Record<string, unknown>) {
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
        return projects(session?.user.id ?? null, input)
      },
      async user(req: IncomingMessage) {
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
        if (!session) return null
        const { name, email } = session.user
        return { name, email }
      },
      close: () => database.close(),
    }
  } catch (error) {
    database.close()
    throw error
  }
}

export function createAuthRoutes(
  env: Environment,
  dir = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'flux-simulator', 'auth'),
) {
  const base = new URL(env.BETTER_AUTH_URL || 'http://127.0.0.1:5173')
  if (
    base.protocol !== 'https:' &&
    !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))
  ) {
    throw Error('Use HTTPS or a loopback address for BETTER_AUTH_URL.')
  }
  const enabled = providers.filter((provider) => {
    const key = provider.toUpperCase()
    return (
      env[key + '_CLIENT_ID'] && env[key + '_CLIENT_SECRET'] && (env.BETTER_AUTH_SECRET?.length ?? 0) >= 32
    )
  })
  let instance: ReturnType<typeof openAuth> | undefined
  const middleware: Connect.NextHandleFunction = async (req: IncomingMessage, res: ServerResponse, next) => {
    const path = req.url?.split('?')[0]
    if (!path?.startsWith('/api/auth/')) return next()
    // Use the direct connection for the local server's rate limiter.
    req.headers['x-simulator-ip'] = req.socket.remoteAddress
    res.setHeader('Cache-Control', 'no-store')
    const reply = (code: number, data: object) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const status = path === '/api/auth/status' && req.method === 'GET'
    if (!enabled.length || req.headers.host !== base.host) {
      if (status)
        return reply(200, { providers: [], user: null, reason: enabled.length ? 'origin' : 'setup' })
      return reply(503, { error: 'Sign-in is unavailable on this origin.' })
    }
    const projects = path === '/api/auth/projects' && req.method === 'POST'
    const post =
      projects || (req.method === 'POST' && ['/api/auth/sign-in/social', '/api/auth/sign-out'].includes(path))
    const callback = req.method === 'GET' && enabled.some((id) => path === '/api/auth/callback/' + id)
    if (!status && !post && !callback) return reply(404, { error: 'Unknown sign-in route.' })
    if (post && req.headers.origin !== base.origin) return reply(403, { error: 'Invalid origin.' })
    try {
      instance ??= openAuth(env, base.origin, dir)
      const auth = await instance
      if (status) return reply(200, { providers: enabled, user: await auth.user(req) })
      if (projects) {
        if (req.headers['content-type'] !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        req.setEncoding('utf8')
        let text = ''
        for await (const chunk of req) {
          text += chunk
          if (text.length > 1100000) return reply(413, { error: 'Project too large.' })
        }
        try {
          const result = await auth.project(req, JSON.parse(text))
          return reply(result.status, result.data)
        } catch {
          return reply(400, { error: 'Invalid project or request.' })
        }
      }
      await auth.handle(req, res)
    } catch {
      if (!res.headersSent) reply(503, { error: 'The sign-in service is unavailable.' })
      else res.end()
    }
  }
  return { middleware, close: async () => (await instance)?.close() }
}
