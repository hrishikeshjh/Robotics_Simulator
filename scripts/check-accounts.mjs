// Exercise the built app on loopback with a temporary database. Provider responses
// stay in this test process, including the browser's external authorization redirect.
import { chromium } from 'playwright'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { testDatabase } from './test-database.ts'
import { production } from '../server/production.ts'
const temp = await mkdtemp(join(tmpdir(), 'simtronix-login-'))
const reserve = createServer().listen(0, '127.0.0.1')
await once(reserve, 'listening')
const port = reserve.address().port
await new Promise((resolve) => reserve.close(resolve))
const app = 'http://127.0.0.1:' + port
const database = await testDatabase()
const env = {
  SIMTRONIX_DATABASE_URL: database.url,
  BETTER_AUTH_URL: app,
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  GITHUB_CLIENT_ID: 'fixture',
  GITHUB_CLIENT_SECRET: 'fixture',
  SIMTRONIX_ADMIN_EMAILS: 'admin@example.org',
}
let admin = true
const network = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input)
  if (url.startsWith(app + '/')) return network(input, init)
  if (url === 'https://github.com/login/oauth/access_token')
    return Response.json({ access_token: 'fixture', token_type: 'bearer', scope: 'read:user,user:email' })
  if (url === 'https://api.github.com/user')
    return Response.json({
      id: admin ? 12 : 13,
      login: admin ? 'admin' : 'other',
      name: admin ? 'Ada Example' : 'Student Example',
    })
  if (url === 'https://api.github.com/user/emails')
    return Response.json([
      { email: admin ? 'admin@example.org' : 'student@example.org', verified: true, primary: true },
    ])
  throw Error('Unexpected external request')
}
const server = await production(env, temp)
server.listen(port, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({
  headless: !process.env.HEADED,
  executablePath: process.env.CHROME_BIN,
  args: process.env.HEADED ? ['--enable-features=Vulkan'] : ['--enable-unsafe-swiftshader'],
})
const errors = []
async function fresh() {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 140))
  })
  await p.route('https://github.com/**', (r) => {
    const url = new URL(r.request().url())
    assert.equal(url.pathname, '/login/oauth/authorize')
    const state = url.searchParams.get('state')
    assert.ok(state)
    return r.fulfill({
      status: 302,
      headers: {
        location: app + '/api/auth/callback/github?code=fixture&state=' + encodeURIComponent(state),
      },
    })
  })
  return p
}
const p = await fresh()
const click = (name) => p.getByRole('button', { name, exact: true }).click()
async function shot(name) {
  if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, name + '.png'), fullPage: true })
}
try {
  await p.goto(app)
  await p.getByRole('heading', { name: 'Sign in to Simtronix' }).waitFor()
  assert.equal(p.url(), app + '/login')
  assert.match(await p.title(), /Sign in/)
  assert.equal(await p.locator('vite-error-overlay').count(), 0)
  await shot('login')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('login-phone')
  await click('Continue with GitHub')
  await p.getByRole('heading', { name: 'Set up your profile' }).waitFor()
  await click('Mint')
  await p.getByLabel('Display name').fill('Ada')
  await p.getByLabel('Where do you study').fill('Robotics lab')
  await p.getByLabel('How much robotics').selectOption({ label: 'Built a few circuits' })
  await p.getByLabel('What would you').selectOption({ label: 'Build a robot' })
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
  await shot('profile-phone')
  await p.setViewportSize({ width: 1440, height: 900 })
  await shot('profile')
  await click('Save and open workbench')
  const tour = p.getByRole('dialog')
  await tour.getByRole('heading', { name: 'Welcome to Simtronix' }).waitFor()
  await click('Next')
  await p.reload()
  await tour.getByRole('heading', { name: 'Keep a copy of your circuit' }).waitFor()
  await click('Back')
  for (let i = 0; i < 12; i++) {
    await click('Next')
    if (i === 3) await shot('guide')
  }
  await click('Run Blink')
  await p.getByRole('button', { name: 'Pause simulation' }).waitFor()
  await click('Stop simulation')
  await click('Your account')
  await p.getByRole('heading', { name: 'Ada', exact: true }).waitFor()
  await click('Edit profile')
  await p.getByRole('heading', { name: 'Edit your profile' }).waitFor()
  assert.equal(await p.getByLabel('Where do you study').inputValue(), 'Robotics lab')
  assert.equal(await p.getByRole('button', { name: 'Mint' }).getAttribute('aria-pressed'), 'true')
  admin = false
  const other = await fresh()
  await other.goto(app + '/login')
  await other.getByRole('button', { name: 'Continue with GitHub' }).click()
  await other.getByText('Set up your profile').waitFor()
  await other.goto(app + '/admin')
  await other.getByText('Administrator access required').waitFor()
  await p.goto(app + '/admin')
  await p.getByText('student@example.org').waitFor()
  await shot('admin')
  await p.getByLabel('Find users').fill('student')
  await click('Search')
  await p.locator('.member').first().waitFor()
  assert.equal(await p.locator('.member').count(), 1)
  p.once('dialog', (d) => d.accept())
  await click('Revoke sessions')
  await p.getByText(/Sessions revoked/).waitFor()
  await other.goto(app + '/profile')
  await other.getByText('Sign in to continue').waitFor()
  await other.close()
  await p.goto(app)
  await click('Select board')
  await click('ESP32 DevKitC V4')
  await click('Run simulation')
  await p.getByRole('button', { name: 'Pause simulation' }).waitFor()
  await click('Stop simulation')
  await p.getByLabel('Sketch language').selectOption('python')
  await click('Run simulation')
  await p
    .locator('.serial pre')
    .getByText(/IO23:1/)
    .waitFor()
  await click('Stop simulation')
  await click('Your account')
  await click('Sign out')
  await p.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
  assert.equal(await p.locator('.tour').count(), 0)
  await click('Sign in')
  await p.getByText('Create a local profile').click()
  await p.getByLabel('Display name').fill('Guest engineer')
  await click('Violet')
  await click('Save and open workbench')
  await click('Guest profile')
  await p.getByRole('heading', { name: 'Guest engineer' }).waitFor()
  assert.equal(await p.getByText('Administration', { exact: true }).count(), 0)
  await click('Edit local profile')
  p.once('dialog', (d) => d.accept())
  await click('Remove profile details')
  await p.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Production login, profile persistence, guided tour, session revocation and logout passed.')
} catch (e) {
  console.error(e, p.url(), (await p.locator('body').innerText()).slice(-550), errors.slice(0, 6))
  await shot('account-error').catch(() => {})
  throw e
} finally {
  await browser.close()
  globalThis.fetch = network
  await new Promise((resolve) => server.close(resolve))
  await database.dispose()
  await rm(temp, { recursive: true, force: true })
}
