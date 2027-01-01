import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr'
import { cloudOrigin, supabaseOrigin } from '../src/cloudOrigin.ts'
import { parseProfile } from '../src/profile.ts'

// Publishable keys identify a Supabase project. They don't grant server privileges.
const publicKey = 'sb_publishable_hpJV0PrjbaYWYoYFT8evUA_iNQBjkwL'
const supported = ['github'] as const
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ADMIN_PAGES = 10
const ADMIN_PAGE_SIZE = 100
const WEEK_MS = 7 * 24 * 3600 * 1000

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SUPABASE_SERVICE_ROLE_KEY?: string
  SIMTRONIX_ADMIN_EMAILS?: string
}

type SupabaseUser = {
  id?: string
  email?: string
  email_confirmed_at?: string | null
  last_sign_in_at?: string | null
  banned_until?: string | null
  app_metadata?: { provider?: unknown }
  user_metadata?: Record<string, unknown>
}

function adminConfig(env: Env) {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || ''
  const admins = new Set(
    (env.SIMTRONIX_ADMIN_EMAILS || '')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  return serviceKey && admins.size ? { serviceKey, admins } : null
}

function isAdmin(user: SupabaseUser | null | undefined, env: Env) {
  const cfg = adminConfig(env)
  return Boolean(
    cfg &&
      user?.email &&
      user.email_confirmed_at &&
      user.app_metadata?.provider === 'github' &&
      cfg.admins.has(user.email.toLowerCase()),
  )
}

function isBanned(user: SupabaseUser, now = Date.now()) {
  if (!user.banned_until) return false
  const ts = Date.parse(user.banned_until)
  return Number.isFinite(ts) && ts > now
}

function adminHeaders(serviceKey: string, extra?: Record<string, string>) {
  return {
    apikey: serviceKey,
    Authorization: 'Bearer ' + serviceKey,
    ...extra,
  }
}

async function listSupabaseUsers(serviceKey: string) {
  const all: SupabaseUser[] = []
  let truncated = false
  for (let page = 1; page <= MAX_ADMIN_PAGES; page++) {
    const res = await fetch(
      `${supabaseOrigin}/auth/v1/admin/users?page=${page}&per_page=${ADMIN_PAGE_SIZE}`,
      { headers: adminHeaders(serviceKey), signal: AbortSignal.timeout(10000) },
    )
    if (!res.ok) throw Error('Supabase admin list failed')
    const data = (await res.json()) as { users?: SupabaseUser[] }
    const batch = Array.isArray(data.users) ? data.users : []
    all.push(...batch)
    if (batch.length < ADMIN_PAGE_SIZE) return { users: all, truncated }
  }
  truncated = true
  return { users: all, truncated }
}

async function handleAdmin(
  actor: SupabaseUser,
  body: Record<string, unknown>,
  env: Env,
  json: (data: object, status?: number) => Response,
  fail: (error: string, status?: number) => Response,
) {
  const cfg = adminConfig(env)
  if (!cfg) return fail('Administration is not configured on this deployment.', 404)
  if (!isAdmin(actor, env)) return fail('Administrator access required.', 403)
  const op = body.op
  if (op === 'overview') {
    const page = Number(body.page ?? 0)
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return fail('Invalid page.')
    const query = String(body.query ?? '')
      .trim()
      .slice(0, 100)
      .toLowerCase()
    const { users, truncated } = await listSupabaseUsers(cfg.serviceKey)
    const now = Date.now()
    const suspended = users.filter((u) => isBanned(u, now)).length
    const recent = users.filter((u) => {
      if (!u.last_sign_in_at) return false
      const ts = Date.parse(u.last_sign_in_at)
      return Number.isFinite(ts) && now - ts <= WEEK_MS
    }).length
    const filtered = users
      .filter((u) => {
        if (!query) return true
        const email = (u.email || '').toLowerCase()
        const name = typeof u.user_metadata?.full_name === 'string' ? u.user_metadata.full_name.toLowerCase() : ''
        return email.includes(query) || name.includes(query)
      })
      .sort((a, b) => Date.parse(b.last_sign_in_at || '') - Date.parse(a.last_sign_in_at || '') || 0)
    const slice = filtered.slice(page * 20, page * 20 + 21)
    return json({
      cloud: true,
      truncated,
      counts: {
        users: users.length,
        suspended,
        recent,
        sessions: 0,
        projects: 0,
        examples: 0,
      },
      more: slice.length > 20,
      users: slice.slice(0, 20).map((row) => ({
        id: row.id || '',
        name:
          typeof row.user_metadata?.full_name === 'string'
            ? row.user_metadata.full_name
            : (row.email || '').split('@')[0],
        email: row.email || '',
        projects: 0,
        sessions: 0,
        admin: isAdmin(row, env),
        banned: isBanned(row, now),
        lastSignIn: row.last_sign_in_at || null,
      })),
    })
  }
  if (op === 'ban' || op === 'unban' || op === 'revoke') {
    const id = typeof body.id === 'string' ? body.id : ''
    if (!uuidPattern.test(id)) return fail('Invalid user ID.')
    if (id === actor.id) return fail('Cannot modify your own administrator account.', 403)
    const targetRes = await fetch(`${supabaseOrigin}/auth/v1/admin/users/${id}`, {
      headers: adminHeaders(cfg.serviceKey),
      signal: AbortSignal.timeout(10000),
    })
    if (targetRes.status === 404) return fail('User not found.', 404)
    if (!targetRes.ok) return fail('Could not verify target user.', 503)
    const target = (await targetRes.json()) as SupabaseUser
    if (isAdmin(target, env)) return fail('Cannot modify an administrator account.', 403)
    if (op === 'ban' || op === 'unban') {
      const updateRes = await fetch(`${supabaseOrigin}/auth/v1/admin/users/${id}`, {
        method: 'PUT',
        headers: adminHeaders(cfg.serviceKey, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ban_duration: op === 'ban' ? '876000h' : 'none' }),
        signal: AbortSignal.timeout(10000),
      })
      if (!updateRes.ok) return fail('Could not update account status.', 503)
      return json({ success: true, banned: op === 'ban' })
    }
    const rpcRes = await fetch(`${supabaseOrigin}/rest/v1/rpc/simtronix_revoke_user_sessions`, {
      method: 'POST',
      headers: adminHeaders(cfg.serviceKey, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ target_user_id: id }),
      signal: AbortSignal.timeout(10000),
    })
    if (rpcRes.status === 404)
      return fail(
        'Session revocation RPC is not installed in Supabase yet. Use Suspend/Restore or install simtronix_revoke_user_sessions.',
        501,
      )
    if (!rpcRes.ok) return fail('Could not revoke sessions.', 503)
    const count = Number(await rpcRes.json().catch(() => 0))
    return json({ revoked: Number.isFinite(count) ? count : 0 })
  }
  return fail('Unknown administration operation.')
}

async function readInput(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 4096) {
      await reader.cancel()
      throw RangeError()
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode()) as Record<string, unknown>
  } catch {
    return null
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const { origin, pathname, searchParams } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' })
    const json = (data: object, status = 200) => Response.json(data, { status, headers })
    const fail = (error: string, status = 400) => json({ error }, status)
    const redirect = (path: string) => {
      headers.set('Location', cloudOrigin + path)
      return new Response(null, { status: 303, headers })
    }
    if (origin !== cloudOrigin) return fail('Open the production site to sign in.', 403)
    const callback = pathname === '/api/auth/callback' && request.method === 'GET'
    const status = pathname === '/api/auth/status' && request.method === 'GET'
    if (!status && !callback) {
      if (request.method !== 'POST') return fail('Unknown route.', 404)
      if (request.headers.get('Origin') !== origin) return fail('Invalid origin.', 403)
      if (pathname === '/api/auth/projects') return fail('Cloud project storage is unavailable. Export a local copy.', 503)
      if (pathname === '/api/auth/admin' && !adminConfig(env))
        return fail('This feature requires the full simulator server.', 404)
      if (!['/api/auth/sign-in/social', '/api/auth/sign-out', '/api/auth/profile', '/api/auth/admin'].includes(pathname))
        return fail('This feature requires the full simulator server.', 404)
      if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')
        return fail('Expected JSON.', 415)
      if (Number(request.headers.get('Content-Length')) > 4096)
        return fail('Request too large.', 413)
    }
    try {
      // One client per request. The browser only receives HttpOnly session cookies.
      const { auth } = createServerClient(supabaseOrigin, publicKey, {
        cookieOptions: { name: '__Host-simutronix', secure: true, httpOnly: true, sameSite: 'lax', path: '/' },
        cookies: {
          encode: 'tokens-only',
          getAll: () => parseCookieHeader(request.headers.get('Cookie') ?? ''),
          setAll(cookies, extra) {
            for (const [key, value] of Object.entries(extra)) headers.set(key, value)
            for (const { name, value, options } of cookies) {
              if (options.maxAge) options.maxAge = name.includes('code-verifier') ? 600 : 604800
              headers.append('Set-Cookie', serializeCookieHeader(name, value, options))
            }
          },
        },
      })
      if (callback) {
        const code = searchParams.get('code')
        if (!code || searchParams.has('error')) return redirect('/login?signin=failed')
        const flowId = searchParams.get('sb_flow_id')
        const { data, error } = await auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
        return redirect(error || data.session?.user.app_metadata.provider !== 'github' ? '/login?signin=failed' : '/profile?welcome=1')
      }
      if (status) {
        const { data, error } = await auth.getUser()
        if (error && error.name !== 'AuthSessionMissingError' && (!error.status || error.status >= 500))
          return fail('Sign-in is temporarily unavailable.', 503)
        const user = data.user
        let profile = null
        try {
          profile = parseProfile(user?.user_metadata.simtronix)
        } catch { /* Missing or invalid display preferences are optional. */ }
        const name = user?.user_metadata.full_name
        return json({
          providers: supported, cloud: true,
          user: user?.email && user.app_metadata.provider === 'github' ? {
            name: typeof name === 'string' ? name : user.email.split('@')[0],
            email: user.email, admin: isAdmin(user, env), profile,
          } : null,
        })
      }
      let body
      try { body = await readInput(request) } catch { return fail('Request too large.', 413) }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Invalid input.')
      if (pathname === '/api/auth/sign-in/social') {
        const provider = supported.find(id => id === body.provider)
        if (!provider) return fail('Provider unavailable.', 503)
        const { data, error } = await auth.signInWithOAuth({
          provider, options: { redirectTo: cloudOrigin + '/api/auth/callback' },
        })
        return error ? fail('Could not start sign-in.', 503) : json({ url: data.url })
      }
      if (pathname === '/api/auth/sign-out') {
        const { error } = await auth.signOut({ scope: 'local' })
        return error ? fail('Could not sign out.', 503) : json({ success: true })
      }
      const { data: { user } } = await auth.getUser()
      if (!user?.email || user.app_metadata.provider !== 'github') return fail('Sign in to continue.', 401)
      if (pathname === '/api/auth/admin') return await handleAdmin(user, body, env, json, fail)
      if (body.email !== user.email) return fail('Your account changed. Reload the page.', 409)
      if (body.op !== 'save' && body.op !== 'remove') return fail('Invalid profile operation.')
      let profile = null
      if (body.op === 'save') {
        try { profile = parseProfile(body.profile) } catch { return fail('Invalid profile.') }
      }
      const { error } = await auth.updateUser({ data: { simtronix: profile } })
      return error ? fail('Could not update profile.', 503) : json({ success: true })
    } catch {
      if (callback) return redirect('/login?signin=failed')
      return fail('Sign-in is temporarily unavailable.', 503)
    }
  },
}
