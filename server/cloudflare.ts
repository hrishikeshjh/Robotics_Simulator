import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr'
import { cloudOrigin, supabaseOrigin } from '../src/cloudOrigin.ts'
import { parseProfile } from '../src/profile.ts'

// Publishable keys identify a Supabase project. They don't grant server privileges.
const publicKey = 'sb_publishable_hpJV0PrjbaYWYoYFT8evUA_iNQBjkwL'
const supported = ['github'] as const
type Env = { ASSETS: { fetch(request: Request): Promise<Response> } }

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
      if (!['/api/auth/sign-in/social', '/api/auth/sign-out', '/api/auth/profile'].includes(pathname))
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
            email: user.email, admin: false, profile,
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
