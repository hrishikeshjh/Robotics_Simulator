import { openDatabase } from '../server/database.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { production } from '../server/production.ts'
import { accounts } from '../server/accounts.ts'

test('hosted routes serve only the app, enforce the public origin and limit compile attempts', async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'sim-host-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const root = join(tmp, 'dist')
  await mkdir(join(root, 'assets'), { recursive: true })
  await writeFile(join(root, 'index.html'), '<html lang="en">Simtronix</html>')
  await writeFile(join(root, 'assets', 'app-123.js'), '/* asset */')
  const env = {
    BETTER_AUTH_URL: 'https://bench.example.org',
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    GITHUB_CLIENT_ID: 'fixture',
    GITHUB_CLIENT_SECRET: 'fixture',
  }
  const database = join(tmp, 'data')
  await assert.rejects(production({ ...env, GITHUB_CLIENT_SECRET: '' }, database, root), /Configure OAuth/)
  const server = await production(env, database, root)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const port = address.port
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  async function send(path: string, body?: string, origin = env.BETTER_AUTH_URL, host = 'bench.example.org') {
    const req = request({
      hostname: '127.0.0.1',
      port,
      path,
      method: body === undefined ? 'GET' : 'POST',
      headers: { host, origin, 'content-type': 'text/plain' },
    })
    const response = once(req, 'response')
    req.end(body)
    const [res] = await response
    let data = ''
    for await (const chunk of res) data += chunk
    return { status: res.statusCode, headers: res.headers, body: data }
  }
  for (const path of ['/', '/login', '/profile', '/admin']) {
    const page = await send(path)
    assert.match(page.body, /data-hosted/)
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/)
    assert.equal(page.headers['cache-control'], 'no-store')
  }
  assert.equal((await send('/healthz')).status, 200)
  assert.equal((await send('/healthz', undefined, undefined, 'unrelated.example')).status, 421)
  for (const path of ['/server/auth.ts', '/.env.local', '/assets/../index.html', '/accounts.sqlite'])
    assert.equal((await send(path)).status, 404)
  assert.match((await send('/assets/app-123.js')).headers['cache-control'], /immutable/)
  assert.equal((await send('/api/diagnose', '{}')).status, 403)
  assert.equal((await send('/api/install', 'Servo')).status, 403)
  assert.equal((await send('/api/libraries', '', 'https://unrelated.example')).status, 403)
  for (let i = 0; i < 20; i++) assert.equal((await send('/api/compile', 'x'.repeat(32001))).status, 413)
  assert.equal((await send('/api/compile', '')).status, 429)
})

test('unverified identities and forged profile roles cannot administer users', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      'CREATE TABLE session(userId TEXT); CREATE TABLE user(id TEXT PRIMARY KEY,email TEXT,emailVerified INTEGER)',
    )
    const users = await accounts(db, 'owner@example.org')
    const user = { id: 'one', name: 'Owner', email: 'owner@example.org', emailVerified: false }
    assert.equal((await users.status(user)).admin, false)
    assert.equal((await users.execute(user, 'admin', { op: 'overview', admin: true })).status, 403)
    assert.equal((await users.execute(undefined, 'admin', { op: 'overview' })).status, 401)
    assert.equal((await (await accounts(db)).status({ ...user, emailVerified: true })).admin, false)
  } finally {
    db.close()
  }
})

test('online backup includes committed WAL data and leaves the live project intact', async (t) => {
  const { execFileSync } = await import('node:child_process')
  const tmp = await mkdtemp(join(tmpdir(), 'sim-backup-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const folder = join(tmp, 'flux-simulator', 'auth')
  await mkdir(folder, { recursive: true })
  const db = new DatabaseSync(join(folder, 'accounts.sqlite'))
  try {
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE sample(id INTEGER); INSERT INTO sample VALUES(42)')
    const filename = execFileSync(process.execPath, ['deploy/backup.mjs', join(tmp, 'copies')], {
      env: { XDG_DATA_HOME: tmp },
      encoding: 'utf8',
    }).trim()
    const copy = new DatabaseSync(filename, { readOnly: true })
    try {
      db.exec('INSERT INTO sample VALUES(43)')
      assert.equal(copy.prepare('SELECT count(*) AS n FROM sample').get()?.n, 1)
      assert.equal(copy.prepare('SELECT id FROM sample').get()?.id, 42)
      assert.equal(db.prepare('SELECT count(*) AS n FROM sample').get()?.n, 2)
    } finally {
      copy.close()
    }
  } finally {
    db.close()
  }
})

test('an invalid PostgreSQL configuration fails closed without printing credentials', () => {
  for (const value of [
    'postgresql://app:private-value@db.example.org/postgres?sslmode=disable',
    'postgresql://app:private-value@',
    'https://app:private-value@db.example.org',
  ]) {
    assert.throws(
      () => openDatabase({ SIMTRONIX_DATABASE_URL: value }, ''),
      (error: Error) => error.message.includes('PostgreSQL') && !error.message.includes('private-value'),
    )
  }
  assert.throws(() => openDatabase({ SIMTRONIX_DATABASE_CA: 'some-ca' }, ''), /SIMTRONIX_DATABASE_URL/)
})
