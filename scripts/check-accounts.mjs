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
  await p.addInitScript(() => {
    let start = 0
    new MutationObserver(() => {
      if (document.getElementById('splash')) {
        if (!start) start = performance.now()
      } else if (start) {
        window.loaderDuration = performance.now() - start
        start = 0
      }
    }).observe(document, { childList: true, subtree: true })
  })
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
async function loaded(label) {
  await p.locator('#splash').waitFor({ state: 'detached' })
  const ms = await p.evaluate(() => window.loaderDuration)
  assert.ok(ms >= 3000, label + ' loader lasted ' + ms + ' ms')
  console.log(label + ' loader ' + Math.round(ms) + ' ms')
  assert.equal(await p.locator('#root[inert], vite-error-overlay').count(), 0)
}
async function shot(name) {
  if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, name + '.png'), fullPage: true })
}
try {
  await p.goto(app)
  await p.locator('#splash .bot').waitFor()
  await p.waitForFunction(() =>
    document
      .querySelector('#splash .charge')
      ?.getAnimations({ subtree: true })
      .some((a) => a.currentTime > 950),
  )
  await shot('robot')
  await loaded('Login')
  assert.equal(
    await p
      .locator('.login')
      .getByText(/guest|local profile/i)
      .count(),
    0,
  )
  assert.equal(await p.locator('.login a').count(), 0)
  await p.getByRole('heading', { name: 'Sign in to Simtronix' }).waitFor()
  assert.equal(p.url(), app + '/login')
  assert.match(await p.title(), /Sign in/)
  assert.equal(await p.locator('vite-error-overlay').count(), 0)
  await shot('login')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('login-phone')
  await click('Continue with GitHub')
  await p.getByText('Connecting to GitHub…').waitFor()
  await p.waitForFunction(() =>
    document
      .querySelector('#splash .charge')
      ?.getAnimations({ subtree: true })
      .some((a) => a.currentTime > 950),
  )
  await shot('robot-phone')
  await p.waitForURL(app + '/profile?welcome=1')
  await loaded('Profile')
  await p.getByRole('heading', { name: 'Set up your profile' }).waitFor()
  assert.equal(await p.locator('.avatars button').count(), 12)
  assert.equal(await p.getByText('Skip for now').count(), 0)
  await click('Luna')
  await shot('luna')
  await click('Kai')
  await click('Leo')
  await p.getByText('More about you').click()
  await p.getByLabel('Display name').fill('Ada')
  await p.getByLabel('Where do you study').fill('Robotics lab')
  await p.getByLabel('How much robotics').selectOption({ label: 'Built a few circuits' })
  await p.getByLabel('What would you').selectOption({ label: 'Build a robot' })
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
  await shot('profile-phone')
  await p.setViewportSize({ width: 1440, height: 900 })
  await shot('profile')
  await p.getByText('More about you').click()
  await shot('mascots')
  // A previous visit as a guest must not suppress the signed-in walkthrough.
  await p.evaluate(() => localStorage.setItem('flux.tour.v1', 'done'))
  await click('Build my first circuit')
  const intro = p.locator('.firstCircuit')
  await intro.getByText('Meet the Arduino Uno').waitFor()
  await loaded('First LED')
  assert.equal(await p.locator('aside:visible, header:visible, .tools:visible').count(), 0)
  assert.equal(await intro.getByText('Tip').count(), 1)
  assert.equal(await intro.getByText('Leo').count(), 1)
  await p.keyboard.press('Escape')
  await shot('first-step')
  await p.keyboard.press('ArrowRight')
  await intro.getByText('A home for your parts').waitFor()
  await p.keyboard.press('ArrowLeft')
  await click('Add a breadboard')
  await click('Place the LED')
  await p.reload()
  await intro.getByText('Meet the LED').waitFor()
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('led-phone')
  await click('Add a resistor')
  await shot('resistor-phone')
  await click('Connect the red wire')
  await click('5 V')
  await intro.getByText(/LED off · 0.0 mA · Open circuit/).waitFor()
  await shot('open-phone')
  await click('0 V')
  await click('Connect ground')
  await intro.getByText(/LED off · 0.0 mA/).waitFor()
  await click('5 V')
  await intro.getByText(/LED on · [1-9].* mA/).waitFor()
  await shot('voltage-phone')
  await p.setViewportSize({ width: 320, height: 568 })
  await shot('voltage-small')
  assert.ok(
    await intro.locator('.buildNext').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  await p.setViewportSize({ width: 1440, height: 900 })
  await shot('voltage')
  await click('See the code')
  await intro.getByText('View the full Arduino sketch').click()
  await intro
    .locator('details code')
    .getByText(/pinMode/)
    .waitFor()
  await shot('sketch')
  await click('Run Blink')
  await intro
    .locator('pre')
    .getByText(/LED off/)
    .waitFor()
  await click('Pause')
  await shot('running')
  await click('Resume')
  assert.equal(await intro.getByText('Tour the workbench controls').count(), 0)
  await click('Open workbench')
  await p.locator('#splash .bot').waitFor()
  await loaded('Workbench')
  assert.equal(await p.locator('.firstCircuit,.tour').count(), 0)
  await click('Settings')
  await click('Replay guided tour')
  const tour = p.getByRole('dialog')
  await tour.getByRole('heading', { name: 'Welcome to Simtronix' }).waitFor()
  assert.equal(await p.locator('aside:visible, .tools:visible').count(), 0)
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
  assert.equal(await p.getByRole('button', { name: 'Leo' }).getAttribute('aria-pressed'), 'true')
  await p.goto(app + '/profile?welcome=1')
  await p.waitForURL(app + '/?bench=1')
  await p.getByRole('button', { name: 'Your account' }).waitFor()
  assert.equal(await intro.count(), 0)
  admin = false
  const other = await fresh()
  await other.goto(app + '/login')
  await other.getByRole('button', { name: 'Continue with GitHub' }).click()
  await other.getByText('Set up your profile').waitFor()
  await other.goto(app + '/admin')
  await other.getByText('Administrator access required').waitFor()
  await p.goto(app + '/admin')
  await p.getByText('student@example.org').waitFor()
  await loaded('Admin')
  await shot('admin')
  await p.getByLabel('Find users').fill('student')
  await click('Search')
  await p.locator('.member:only-child').getByText('student@example.org').waitFor()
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
  await click('Project menu')
  await p.getByLabel('Project name').fill('My saved circuit')
  await click('Project menu')
  const snapshot = () => p.evaluate(() => JSON.stringify(localStorage))
  const saved = await snapshot()
  await click('Settings')
  await click('Build your first circuit')
  await intro.getByText('Meet the Arduino Uno').waitFor()
  await intro.getByText('Leo').waitFor()
  await click('Add a breadboard')
  await click('Close practice')
  await loaded('Return from replay')
  await p.getByTitle('Project menu', { exact: true }).getByText('My saved circuit').waitFor()
  assert.equal(await snapshot(), saved)
  await p.getByLabel('Sketch language').selectOption('python')
  await click('Run simulation')
  await p
    .locator('.serial pre')
    .getByText(/IO23:1/)
    .waitFor()
  await click('Stop simulation')
  await click('Your account')
  await click('Sign out')
  await p.waitForURL(app + '/login')
  await loaded('Sign out')
  await p.getByRole('button', { name: 'Continue with GitHub' }).waitFor()
  assert.equal(
    await p
      .locator('.login')
      .getByText(/guest|local profile/i)
      .count(),
    0,
  )
  await p.goto(app + '/profile?guest=1')
  await p.getByText('Sign in to continue').waitFor()
  assert.equal(await p.getByLabel('Display name').count(), 0)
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
