// Run against a local dev or preview server. All projects use a fresh browser profile.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const address = process.env.APP || 'http://127.0.0.1:5173/'
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(address).hostname))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const field = (name) => page.getByLabel(name, { exact: true })
const shot = async (name) => {
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
}
const read = (key = 'flux.project.v1') => page.evaluate((key) => localStorage.getItem(key), key)
const history = async () => {
  await click('Project menu')
  await click('Projects & history')
}
const upload = async (body) => {
  await click('Project menu')
  const picker = page.waitForEvent('filechooser')
  await click('Open project')
  await (await picker).setFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(body) })
}
const checkWidth = async (selector) => {
  const overflow = await page.locator(selector).evaluate((node) => node.scrollWidth - node.clientWidth)
  assert.ok(overflow <= 1, selector + ' overflowed by ' + overflow + 'px')
}
try {
  await page.goto(address)
  await click('Skip tour')
  assert.match(await page.title(), /Simtronix/)
  assert.equal(new URL(page.url()).origin, new URL(address).origin)
  assert.equal(await page.locator('vite-error-overlay').count(), 0)
  await click('Run simulation')
  await page.locator('.serial pre').getByText(/LED on/).waitFor()
  await click('Pause simulation')
  await click('Resume simulation')
  await click('Stop simulation')
  const original = await read()
  await upload('invalid')
  await page.getByText(/Invalid Simtronix project/).waitFor()
  assert.equal(await read(), original)
  const next = JSON.stringify({ ...JSON.parse(original), name: 'Imported blink', code: '// Lab copy' })
  await upload(next)
  await click('Cancel import')
  assert.equal(await read(), original)
  await upload(next)
  await page.getByText('Imported blink', { exact: true }).waitFor()
  assert.equal(await page.getByText(/Invalid Simtronix project/).count(), 0)
  await shot('preview')
  await click('Open local copy')
  await page.locator('.project').getByText('Imported blink').waitFor()
  await page.reload()
  await page.locator('.project').getByText('Imported blink').waitFor()
  await history()
  await page.getByText('Before opening Imported blink').waitFor()
  await field('Snapshot name').fill('Rover lab ' + 'A'.repeat(85))
  await field('Snapshot name').press('Enter')
  await page.getByText('Snapshot saved.').waitFor()
  await field('Find a snapshot').fill('missing')
  await page.getByText('No snapshots match this name.').waitFor()
  await field('Find a snapshot').fill('ROVER')
  assert.equal(await page.locator('.snapshots button').count(), 1)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 })
    for (const selector of ['header', '.vault', '.snapshots']) await checkWidth(selector)
  }
  await field('Find a snapshot').fill('before opening')
  await page.locator('.snapshots button').click()
  await click('Open local copy')
  await page.locator('.project').getByText('Blink circuit').waitFor()
  assert.equal(JSON.parse(await read()).code, JSON.parse(original).code)
  // Importing a different board must preserve its previous autosave too.
  const esp = {
    name: 'Distance sensor',
    code: '// Sensor',
    circuit: { layout: JSON.parse(original).circuit.layout, parts: [], target: 'esp32' },
  }
  await page.evaluate((body) => localStorage.setItem('flux.project.v1.esp32', body), JSON.stringify(esp))
  await upload(JSON.stringify({ ...esp, name: 'Sensor experiment' }))
  await click('Open local copy')
  await page.locator('.project').getByText('Sensor experiment').waitFor()
  assert.equal(JSON.parse(await read('flux.project.v1.esp32')).name, 'Sensor experiment')
  assert.equal(JSON.parse(await read()).name, 'Blink circuit')
  await history()
  await page.getByText('Before switching · Distance sensor').waitFor()
  await click('Close')
  await click('Select board')
  await page.locator('.boardMenu button').first().click()
  await page.locator('.project').getByText('Blink circuit').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await history()
  await page.locator('.snapshots button').first().waitFor()
  await shot('history')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await click('Add parts')
  const search = field('Search parts')
  await click('Motors')
  await search.fill('DHT22')
  await click('Search all groups')
  await search.press('ArrowDown')
  assert.match(await page.locator(':focus').innerText(), /DHT22/)
  await page.keyboard.press('ArrowUp')
  await search.press('Escape')
  assert.equal(await search.inputValue(), '')
  await search.fill('AMS1117')
  await page.getByText(/No bench match · Catalog/).waitFor()
  await click('Clear parts search')
  assert.equal(await search.inputValue(), '')
  await search.press('Escape')
  const damaged = '{"version":99,"name":"Keep this file"}'
  await page.evaluate((text) => localStorage.setItem('flux.project.v1', text), damaged)
  await page.reload()
  await click('Recovery file')
  const download = page.waitForEvent('download')
  await click('Download recovery file')
  assert.equal(await readFile(await (await download).path(), 'utf8'), damaged)
  assert.deepEqual(errors, [])
  console.log('Passed local import, recovery, snapshot restore, search, keyboard controls and layout checks.')
} finally {
  await browser.close()
}
