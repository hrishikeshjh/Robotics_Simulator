import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const address = process.env.APP || 'http://127.0.0.1:5173/'
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(address).hostname))
const browser = await chromium.launch({
  headless: !process.env.HEADED,
  executablePath: process.env.CHROME_BIN,
  args: process.env.HEADED ? ['--enable-features=Vulkan'] : ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
p.setDefaultTimeout(30000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const label = (name) => p.getByLabel(name, { exact: true })
const dialog = p.getByRole('dialog', { name: 'Project tutorials' })
const card = p.getByRole('region', { name: 'Tutorial step' })
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
}
try {
  p.setDefaultTimeout(12000)
  await p.route('**/api/auth/projects', (r) => r.fulfill({ json: { items: [] } }))
  await p.goto(address)
  await click('Skip tour')
  await click('Project menu')
  await click('Project tutorials')
  await dialog.waitFor()
  const entries = dialog.locator('nav button')
  assert.equal(await entries.count(), 10)
  for (let i = 0; i < 10; i++) {
    await entries.nth(i).click()
    assert.equal(await dialog.locator('article h3').count(), 6)
    assert.ok((await entries.nth(i).innerText()).includes(await dialog.locator('article h2').innerText()))
  }
  await entries.nth(4).click()
  await shot('tutorials')
  await click('Start project')
  await click('Next step')
  await card.getByText('2 / 6').waitFor()
  await p.reload()
  await card.getByText('2 / 6').waitFor()
  await click('Run simulation')
  const output = p.locator('.serial pre')
  await output.getByText(/temp_C:24.00 rh:55.00/).waitFor()
  await click('Add parts')
  await click('On bench')
  await label('Search parts').fill('SHT40')
  await p.locator('.inventoryRows button').first().click()
  await label('Humidity (%)').fill('70')
  await output.getByText(/rh:70.00/).waitFor()
  await shot('guide-running')
  await click('Stop simulation')
  await click('Read full tutorial')
  await p.setViewportSize({ width: 390, height: 844 })
  await label('Choose a tutorial').selectOption('10-scan')
  await dialog.getByRole('heading', { name: 'Obstacle-scanning robot', exact: true }).waitFor()
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shot('tutorial-phone')
  await click('Close tutorials')
  await p.setViewportSize({ width: 1440, height: 900 })
  await click('End tutorial')
  await p.reload()
  await click('Project menu')
  await click('Projects & history')
  await click('Device')
  await p
    .getByText(/Before tutorial/)
    .first()
    .waitFor()
  assert.equal(await card.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Ten guides, bookmark recovery, live alarm, mobile reader and snapshot passed')
} catch (e) {
  await shot('tutorial-failure')
  throw e
} finally {
  await browser.close()
}
