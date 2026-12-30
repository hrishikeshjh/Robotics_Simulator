import { encodeProject } from '../src/project.ts'
import { lightLab } from '../src/lightLab.ts'
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, generateKeyPairSync, sign } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testDatabase } from '../scripts/test-database.ts'
import { createAuthRoutes } from '../server/auth.ts'

async function fixture(t: TestContext, configured: boolean | 'google' | 'readOnly') {
  const dir = await mkdtemp(join(tmpdir(), 'simulator-auth-'))
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const origin = 'http://127.0.0.1:' + address.port
  const database = await testDatabase()
  const env = {
    SIMTRONIX_DATABASE_URL: database.url,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    SIMTRONIX_ADMIN_EMAILS: 'Student@example.org',
    GOOGLE_CLIENT_ID: 'test-google',
    GOOGLE_CLIENT_SECRET: 'test-google-secret',
    GITHUB_CLIENT_ID: 'test-github',
    GITHUB_CLIENT_SECRET: 'test-github-secret',
  }
  if (configured === 'readOnly') env.GOOGLE_CLIENT_SECRET = env.GITHUB_CLIENT_SECRET = ''
  if (configured === 'google') env.GITHUB_CLIENT_SECRET = ''
  const routes = createAuthRoutes(configured ? env : {}, dir)
  server.on('request', (req, res) =>
    routes.middleware(req, res, () => {
      res.writeHead(404).end()
    }),
  )
  t.after(async () => {
    server.close()
    await routes.close()
    await database.dispose()
    await rm(dir, { recursive: true })
  })
  const request = (path: string, body?: object, cookie = '', source = origin) =>
    fetch(origin + '/api/auth/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin: source, cookie, 'content-type': 'application/json' },
      redirect: 'manual',
      body: JSON.stringify(body),
    })
  return { origin, request }
}
const cookies = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')

test('guest mode keeps the bench available without a configured identity provider', async (t) => {
  const { request } = await fixture(t, false)
  const status = await request('status')
  assert.deepEqual(await status.json(), { providers: [], user: null, reason: 'setup' })
  assert.equal((await request('sign-in/social', { provider: 'github' })).status, 503)
})
test('both providers issue state-bound redirects and require a same-origin request', async (t) => {
  const { request, origin } = await fixture(t, true)
  assert.deepEqual(await (await request('status')).json(), { providers: ['google', 'github'], user: null })
  for (const provider of ['google', 'github']) {
    const body = { provider, callbackURL: '/', errorCallbackURL: '/?signin=failed' }
    assert.equal((await request('sign-in/social', body, '', 'https://example.org')).status, 403)
    const res = await request('sign-in/social', body)
    const data = await res.json()
    assert.equal(res.status, 200, JSON.stringify(data))
    const redirect = new URL(data.url)
    assert.equal(
      redirect.origin,
      provider === 'google' ? 'https://accounts.google.com' : 'https://github.com',
    )
    assert.equal(redirect.searchParams.get('redirect_uri'), origin + '/api/auth/callback/' + provider)
    assert.ok(redirect.searchParams.get('state'))
    assert.ok(redirect.searchParams.get('code_challenge'))
    assert.ok(cookies(res))
    const denied = await request(
      'callback/' + provider + '?error=access_denied&state=' + redirect.searchParams.get('state'),
      undefined,
      cookies(res),
    )
    assert.equal(denied.status, 302)
    assert.equal(new URL(denied.headers.get('location')!, origin).searchParams.get('signin'), 'failed')
  }
  assert.equal((await (await request('status')).json()).user, null)
})

test('GitHub callback creates a private session and logout invalidates it', async (t) => {
  const { request } = await fixture(t, true)
  const network = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith('http://127.0.0.1:')) return network(input, init)
    if (url === 'https://github.com/login/oauth/access_token')
      return Response.json({
        access_token: 'fixture-access',
        token_type: 'bearer',
        scope: 'read:user,user:email',
      })
    if (url === 'https://api.github.com/user')
      return Response.json({ id: 1234, login: 'robot', name: 'Robot Tester' })
    if (url === 'https://api.github.com/user/emails')
      return Response.json([{ email: 'robot@example.com', verified: true, primary: true }])
    throw Error('Unexpected network request')
  })
  const res = await request('sign-in/social', { provider: 'github', callbackURL: '/' })
  const state = new URL((await res.json()).url).searchParams.get('state')
  const callback = await request('callback/github?code=fixture&state=' + state, undefined, cookies(res))
  assert.equal(callback.status, 302)
  assert.match(callback.headers.get('set-cookie') || '', /HttpOnly/i)
  const session = cookies(callback)
  const status = await request('status', undefined, session)
  assert.deepEqual((await status.json()).user, {
    name: 'Robot Tester',
    email: 'robot@example.com',
    profile: null,
    admin: false,
  })
  assert.equal((await request('admin', { op: 'overview' }, session)).status, 403)
  assert.equal((await request('profile', { op: 'save' })).status, 401)
  const profile = {
    displayName: 'Ada',
    college: 'Engineering College',
    experience: 'New to robotics',
    goal: 'Build a robot',
    mascot: 'Mint',
  }
  const save = { op: 'save', email: 'robot@example.com', profile }
  assert.equal((await request('profile', save, session, 'https://example.org')).status, 403)
  assert.equal((await request('profile', { ...save, email: 'someone@example.org' }, session)).status, 409)
  assert.equal(
    (await request('profile', { ...save, profile: { ...profile, mascot: 'https://example.org' } }, session))
      .status,
    400,
  )
  assert.equal(
    (await request('profile', { ...save, profile: { ...profile, admin: true } }, session)).status,
    200,
  )
  const updated = (await (await request('status', undefined, session)).json()).user
  assert.deepEqual(updated.profile, profile)
  assert.equal(updated.admin, false)
  assert.equal((await request('profile', { ...save, op: 'remove' }, session)).status, 200)
  assert.equal((await (await request('status', undefined, session)).json()).user.profile, null)
  const body = encodeProject(lightLab('uno'))
  const saved = await request('projects', { op: 'create', body }, session)
  assert.equal(saved.status, 200)
  const { id } = await saved.json()
  assert.equal(
    (await request('projects', { op: 'open', id }, session, 'https://unrelated.example')).status,
    403,
  )
  assert.equal((await (await request('projects', { op: 'open', id }, session)).json()).body, body)
  assert.equal((await request('sign-out', {}, session)).status, 200)
  assert.equal((await request('projects', { op: 'open', id }, session)).status, 404)
  assert.equal((await (await request('status', undefined, session)).json()).user, null)
})

test('a Google-only server accepts a simulated identity and keeps GitHub unavailable', async (t) => {
  const { request, origin } = await fixture(t, 'google')
  const status = await request('status')
  assert.deepEqual((await status.json()).providers, ['google'])
  const network = globalThis.fetch
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const now = Math.floor(Date.now() / 1000)
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'test-google',
    sub: '12345',
    iat: now,
    exp: now + 600,
    name: 'Robot Student',
    email: 'student@example.org',
    email_verified: true,
  }
  const body = [{ alg: 'RS256', kid: 'test', typ: 'JWT' }, claims]
    .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.')
  const idToken = body + '.' + sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith(origin + '/')) return network(input, init)
    if (url === 'https://oauth2.googleapis.com/token')
      return Response.json({ access_token: 'test', token_type: 'Bearer', id_token: idToken, expires_in: 600 })
    if (url === 'https://www.googleapis.com/oauth2/v3/certs')
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256' }] })
    throw Error('Unexpected network request')
  })
  const start = await request('sign-in/social', { provider: 'google', callbackURL: '/' })
  const state = new URL((await start.json()).url).searchParams.get('state')
  const callback = await request('callback/google?code=fixture&state=' + state, undefined, cookies(start))
  assert.equal(callback.status, 302)
  const signedIn = await request('status', undefined, cookies(callback))
  assert.deepEqual((await signedIn.json()).user, {
    name: claims.name,
    email: claims.email,
    profile: null,
    admin: true,
  })
  const overview = await (await request('admin', { op: 'overview' }, cookies(callback))).json()
  assert.deepEqual(overview.counts, { projects: 0, examples: 0, sessions: 1, users: 1 })
  assert.equal(overview.users[0].admin, true)
  assert.equal(
    (await request('admin', { op: 'revoke', id: overview.users[0].id }, cookies(callback))).status,
    403,
  )
})

if (process.env.SIMTRONIX_TEST_DATABASE_URL)
  test('PostgreSQL without OAuth exposes only guest reads', async (t) => {
    const { request } = await fixture(t, 'readOnly')
    assert.equal((await request('projects', { op: 'packages' })).status, 200)
    assert.equal(
      (await request('projects', { op: 'create', body: encodeProject(lightLab('uno')) })).status,
      401,
    )
    assert.equal((await request('admin', { op: 'overview' })).status, 503)
    assert.equal((await request('sign-in/social', { provider: 'github' })).status, 503)
  })
