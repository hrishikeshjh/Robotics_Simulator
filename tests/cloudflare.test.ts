import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../server/cloudflare.ts'
import { cloudOrigin, supabaseOrigin } from '../src/cloudOrigin.ts'

const env = { ASSETS: { fetch: async () => new Response('static') } }
const user = {
  app_metadata: {provider:'github'}, id: 'user-1', email: 'student@example.org',
  user_metadata: { full_name: 'Ana', admin: true },
}
function call(path: string, body?: object, cookie = '', origin = cloudOrigin) {
  return worker.fetch(new Request(cloudOrigin + '/api/auth/' + path, {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    headers: { origin, cookie, 'Content-Type': 'application/json' },
  }), env)
}
function cookies(r: Response) {
  const values = r.headers.getSetCookie().filter(c => !c.includes('Max-Age=0'))
  for (const cookie of values) {
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    assert.match(cookie, /SameSite=Lax/)
  }
  return values.map(c => c.split(';')[0]).join('; ')
}

test('Worker rejects cross-origin writes, unknown providers and missing credentials', async () => {
  assert.equal((await call('sign-out', {}, '', 'https://elsewhere.example')).status, 403)
  assert.equal((await call('sign-in/social', {provider:'google'})).status, 503)
  assert.equal((await call('profile', {op:'remove',email:user.email})).status, 401)
  assert.equal((await call('profile', {value:'x'.repeat(4097)})).status, 413)
  assert.equal((await call('admin', {op:'overview'})).status, 404)
  assert.equal((await call('callback?error=denied')).headers.get('location'), cloudOrigin + '/login?signin=failed')
  assert.equal(await (await worker.fetch(new Request(cloudOrigin+'/login'), env)).text(), 'static')
})

test('GitHub PKCE, verified profile and sign-out', async t => {
  const provider = 'github'
  let loggedOut = false
  let challenge = ''
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input,init)
    const url = new URL(req.url)
    assert.equal(url.origin, supabaseOrigin)
    if (url.pathname.endsWith('/token')) {
      const body = await req.json()
      assert.equal(url.searchParams.get('grant_type'),'pkce')
      assert.equal(body.auth_code, 'example')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.code_verifier))
      assert.equal(Buffer.from(digest).toString('base64url'),challenge)
      return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user})
    }
    assert.equal(req.headers.get('Authorization'), 'Bearer fixture-access')
    if (url.pathname.endsWith('/user')) {
      if (req.method === 'PUT') {
        const saved = (await req.json()).data.simtronix
        assert.equal(saved.displayName, 'Ana')
        assert.equal(saved.mascot, 'Luna')
      }
      return Response.json(user)
    }
    if (url.pathname.endsWith('/logout')) {
      loggedOut = true
      return new Response(null,{status:204})
    }
    throw Error('Unexpected request')
  })
  const start = await call('sign-in/social', {provider,callbackURL:'https://elsewhere.example'})
  assert.equal(start.status,200)
  const url = new URL((await start.json()).url)
  assert.equal(url.origin, supabaseOrigin)
  assert.equal(url.pathname, '/auth/v1/authorize')
  assert.equal(url.searchParams.get('provider'),provider)
  challenge = url.searchParams.get('code_challenge')!
  assert.equal(url.searchParams.get('code_challenge_method')?.toLowerCase(),'s256')
  const redirect = new URL(url.searchParams.get('redirect_to')!)
  assert.equal(redirect.origin + redirect.pathname, cloudOrigin + '/api/auth/callback')
  redirect.searchParams.set('code','example')
  const callback = await call('callback'+redirect.search, undefined, cookies(start))
  assert.equal(callback.headers.get('location'),cloudOrigin+'/profile?welcome=1')
  const session = cookies(callback)
  assert.ok(session)
  const status = await call('status', undefined, session)
  assert.match(status.headers.get('Cache-Control')!,/no-store/)
  const data = await status.json()
  assert.deepEqual(data.providers,[provider])
  assert.equal(data.user.email,user.email)
  assert.equal(data.user.admin,false)
  assert.doesNotMatch(JSON.stringify(data), /fixture-access|fixture-refresh/)
  const profile = {displayName:'Ana',college:'',mascot:'Luna',experience:'',goal:''}
  assert.equal((await call('profile',{op:'save',email:user.email,profile},session)).status,200)
  const logout = await call('sign-out', {}, session)
  assert.equal(logout.status,200)
  assert.ok(loggedOut)
  assert.match(logout.headers.get('Set-Cookie')!, /Max-Age=0/)
})

test('Cloudflare admin enforces verified allowlist, lists users, suspends/restores, and handles revoke RPC', async (t) => {
  const adminId = '11111111-1111-4111-8111-111111111111'
  const studentId = '22222222-2222-4222-8222-222222222222'
  const adminUser = {
    app_metadata: { provider: 'github' },
    id: adminId,
    email: 'admin@example.org',
    email_confirmed_at: '2026-12-01T00:00:00Z',
    last_sign_in_at: new Date().toISOString(),
    user_metadata: { full_name: 'Owner' },
  }
  const studentUser = {
    app_metadata: { provider: 'github' },
    id: studentId,
    email: 'student@example.org',
    email_confirmed_at: '2026-12-01T00:00:00Z',
    last_sign_in_at: new Date().toISOString(),
    user_metadata: { full_name: 'Ana', admin: true },
  }
  const unverifiedAdmin = {
    ...adminUser,
    email_confirmed_at: null,
  }
  const adminEnv = {
    ...env,
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret-fixture',
    SIMTRONIX_ADMIN_EMAILS: 'Admin@Example.org',
  }
  let current: Record<string, unknown> = adminUser
  let rpcStatus = 404
  let lastBanBody: unknown = null
  const callWithEnv = (path: string, body?: object, cookie = '') =>
    worker.fetch(
      new Request(cloudOrigin + '/api/auth/' + path, {
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        headers: { origin: cloudOrigin, cookie, 'Content-Type': 'application/json' },
      }),
      adminEnv,
    )
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    assert.equal(url.origin, supabaseOrigin)
    if (url.pathname === '/auth/v1/user') return Response.json(current)
    if (url.pathname === '/auth/v1/token') {
      return Response.json({
        access_token: 'fixture-access',
        refresh_token: 'fixture-refresh',
        expires_in: 3600,
        token_type: 'bearer',
        user: current,
      })
    }
    if (url.pathname === '/auth/v1/admin/users' && req.method === 'GET') {
      assert.equal(req.headers.get('Authorization'), 'Bearer service-secret-fixture')
      return Response.json({ users: [adminUser, studentUser] })
    }
    if (url.pathname === `/auth/v1/admin/users/${studentId}` && req.method === 'GET')
      return Response.json(studentUser)
    if (url.pathname === `/auth/v1/admin/users/${adminId}` && req.method === 'GET')
      return Response.json(adminUser)
    if (url.pathname === `/auth/v1/admin/users/${studentId}` && req.method === 'PUT') {
      lastBanBody = await req.json()
      return Response.json({ ...studentUser, banned_until: '2126-01-01T00:00:00Z' })
    }
    if (url.pathname === '/rest/v1/rpc/simtronix_revoke_user_sessions') {
      return rpcStatus === 200 ? Response.json(3) : new Response(null, { status: rpcStatus })
    }
    throw Error('Unexpected request: ' + url.pathname)
  })
  const start = await callWithEnv('sign-in/social', { provider: 'github' })
  const redirect = new URL(new URL((await start.json()).url).searchParams.get('redirect_to')!)
  redirect.searchParams.set('code', 'example')
  const session = cookies(await callWithEnv('callback' + redirect.search, undefined, cookies(start)))

  // Unverified email or forged user_metadata.admin cannot access admin.
  current = unverifiedAdmin
  assert.equal((await (await callWithEnv('status', undefined, session)).json()).user.admin, false)
  assert.equal((await callWithEnv('admin', { op: 'overview' }, session)).status, 403)
  current = studentUser
  assert.equal((await (await callWithEnv('status', undefined, session)).json()).user.admin, false)
  assert.equal((await callWithEnv('admin', { op: 'overview' }, session)).status, 403)

  // Verified admin succeeds, cannot mutate self, invalid UUID fails.
  current = adminUser
  assert.equal((await (await callWithEnv('status', undefined, session)).json()).user.admin, true)
  const overviewRes = await callWithEnv('admin', { op: 'overview', query: 'ana', page: 0 }, session)
  assert.equal(overviewRes.status, 200)
  const overview = await overviewRes.json()
  assert.equal(overview.cloud, true)
  assert.equal(overview.counts.users, 2)
  assert.equal(overview.users.length, 1)
  assert.equal(overview.users[0].email, 'student@example.org')
  assert.equal(overview.users[0].admin, false)
  assert.doesNotMatch(JSON.stringify(overview), /service-secret-fixture|fixture-access/)

  assert.equal((await callWithEnv('admin', { op: 'ban', id: '../bad' }, session)).status, 400)
  assert.equal((await callWithEnv('admin', { op: 'ban', id: adminId }, session)).status, 403)

  // Suspend and restore work directly via Supabase Auth Admin API.
  const banRes = await callWithEnv('admin', { op: 'ban', id: studentId }, session)
  assert.equal(banRes.status, 200)
  assert.deepEqual(lastBanBody, { ban_duration: '876000h' })
  assert.equal((await banRes.json()).banned, true)

  const unbanRes = await callWithEnv('admin', { op: 'unban', id: studentId }, session)
  assert.equal(unbanRes.status, 200)
  assert.deepEqual(lastBanBody, { ban_duration: 'none' })
  assert.equal((await unbanRes.json()).banned, false)

  // Revoke reports 501 if optional RPC is absent, and returns count when present.
  assert.equal((await callWithEnv('admin', { op: 'revoke', id: studentId }, session)).status, 501)
  rpcStatus = 200
  const revokeRes = await callWithEnv('admin', { op: 'revoke', id: studentId }, session)
  assert.equal(revokeRes.status, 200)
  assert.equal((await revokeRes.json()).revoked, 3)
})
