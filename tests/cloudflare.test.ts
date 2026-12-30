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
