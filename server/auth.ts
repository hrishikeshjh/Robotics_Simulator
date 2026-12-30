import { accounts } from './accounts.ts'
import { projectStore } from './projects.ts'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openDatabase, closeDatabase, protectTables } from './database.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect } from 'vite'

type Environment = Record<string, string | undefined>
const providers = ['google', 'github'] as const

export async function openAuth(env: Environment, baseURL: string, dir: string) {
  const [{ betterAuth }, { getMigrations }, { fromNodeHeaders, toNodeHandler }] = await Promise.all([
    import('better-auth'),
    import('better-auth/db/migration'),
    import('better-auth/node'),
  ])
  const database = openDatabase(env, dir)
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
      onAPIError: { errorURL: baseURL + '/login?signin=failed' },
    })
    const { runMigrations } = await getMigrations(auth.options)
    await runMigrations()
    const projects = await projectStore(database)
    const users = await accounts(database, env.SIMTRONIX_ADMIN_EMAILS)
    await protectTables(database)
    return {
      handle: toNodeHandler(auth),
      async execute(req: IncomingMessage, route: string, input: Record<string, unknown>, guest: boolean) {
        if (guest) return projects(null, input)
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
        return route === 'projects'
          ? projects(session?.user.id ?? null, input)
          : users.execute(session?.user, route, input)
      },
      async user(req: IncomingMessage) {
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
        if (!session) return null
        return users.status(session.user)
      },
      close: () => closeDatabase(database),
    }
  } catch (error) {
    await closeDatabase(database)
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
  const connect = () =>
    (instance ??= openAuth(env, base.origin, dir).catch((error) => {
      instance = undefined
      throw error
    }))
  const ready = async () => {
    if (!enabled.length)
      throw Error('Configure OAuth credentials and a stable secret before starting production.')
    await connect()
  }
  const middleware: Connect.NextHandleFunction = async (req: IncomingMessage, res: ServerResponse, next) => {
    const path = req.url?.split('?')[0]
    if (!path?.startsWith('/api/auth/')) return next()
    // Only the hosted loopback server receives the client address from our configured proxy.
    req.headers['x-simulator-ip'] =
      env.NODE_ENV === 'production' && typeof req.headers['x-simtronix-client'] === 'string'
        ? req.headers['x-simtronix-client']
        : req.socket.remoteAddress
    res.setHeader('Cache-Control', 'no-store')
    const reply = (code: number, data: object) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const status = path === '/api/auth/status' && req.method === 'GET'
    const guestProjects =
      !enabled.length &&
      !!env.SIMTRONIX_DATABASE_URL &&
      (env.BETTER_AUTH_SECRET?.length ?? 0) >= 32 &&
      path === '/api/auth/projects' &&
      req.method === 'POST'
    if ((!enabled.length && !guestProjects) || req.headers.host !== base.host) {
      if (status)
        return reply(200, { providers: [], user: null, reason: enabled.length ? 'origin' : 'setup' })
      return reply(503, { error: 'Sign-in is unavailable on this origin.' })
    }
    const route = path.slice('/api/auth/'.length)
    const custom = ['projects', 'admin', 'profile'].includes(route) && req.method === 'POST'
    const post =
      custom || (req.method === 'POST' && ['/api/auth/sign-in/social', '/api/auth/sign-out'].includes(path))
    const callback = req.method === 'GET' && enabled.some((id) => path === '/api/auth/callback/' + id)
    if (!status && !post && !callback) return reply(404, { error: 'Unknown sign-in route.' })
    if (post && req.headers.origin !== base.origin) return reply(403, { error: 'Invalid origin.' })
    try {
      const auth = await connect()
      if (status) return reply(200, { providers: enabled, user: await auth.user(req) })
      if (custom) {
        if (req.headers['content-type'] !== 'application/json') return reply(415, { error: 'Expected JSON.' })
        req.setEncoding('utf8')
        let text = ''
        for await (const chunk of req) {
          text += chunk
          if (text.length > (route === 'projects' ? 1100000 : 4096))
            return reply(413, { error: 'Request too large.' })
        }
        try {
          const result = await auth.execute(req, route, JSON.parse(text), guestProjects)
          return reply(result.status, result.data)
        } catch (error) {
          if (error instanceof Error && 'code' in error) throw error
          return reply(400, { error: 'Invalid input. Check the supplied fields.' })
        }
      }
      await auth.handle(req, res)
    } catch {
      if (!res.headersSent) reply(503, { error: 'The sign-in service is unavailable.' })
      else res.end()
    }
  }
  return { middleware, ready, close: async () => (await instance)?.close() }
}
