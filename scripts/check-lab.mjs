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
p.setDefaultTimeout(15000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const label = (name) => p.getByLabel(name, { exact: true })
const examples = async () => {
  await click('Project menu')
  await click('Projects & history')
  await click('Examples')
}
const open = async (name) => {
  await examples()
  await p.getByRole('button', { name }).click()
  await click('Open local copy')
}
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
}
const output = p.locator('.serial pre')
try {
  await p.route('**/api/auth/projects', (r) => r.fulfill({ json: { items: [] } }))
  await p.goto(address)
  await click('Skip tour')
  await open(/Two-wheel rover/)
  await click('Course settings')
  await click('Design chassis')
  await click('Add panel')
  await label('Panel X').fill('13')
  await label('Panel width').fill('19')
  await p.getByText('Wheel drive', { exact: true }).click()
  await label('Track width').fill('19')
  await p.reload()
  await click('Course settings')
  await label('Deck panel').selectOption('1')
  assert.equal(await label('Panel X').inputValue(), '13')
  await shot('chassis')
  await click('Course settings')
  await click('Run simulation')
  await click('Serial plotter')
  await label('Plot source').selectOption('distance')
  const download = p.waitForEvent('download').catch(() => undefined)
  await p.locator('.serialPlot a').click()
  assert.equal((await download).suggestedFilename(), 'rover.csv')
  await click('Stop simulation')
  await click('Serial plotter')
  await examples()
  await p.locator('.componentManager summary').click()
  await label('Import component').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schema":1}'),
  })
  await p.getByText(/Rejected file/).waitFor()
  await click('Install half-adder 1.0.0')
  await p.getByText(/Installed. Find/).waitFor()
  await shot('packages')
  await click('Close')
  await click('Circuit')
  await click('Add parts')
  await click('Catalog')
  await label('Search parts').fill('half-adder')
  await p.locator('.inventoryRows button').first().click()
  await p.getByText(/Verified half-adder/).waitFor()
  await examples()
  await p.locator('.componentManager summary').click()
  await click('Remove half-adder 1.0.0')
  await click('Close')
  await p.reload()
  await click('Circuit')
  await click('Add parts')
  await click('On bench')
  await label('Search parts').fill('half-adder')
  await p.locator('.inventoryRows button').first().click()
  await p.getByText(/Verified half-adder/).waitFor()
  await open(/Full adder/)
  await click('Run simulation')
  await output.getByText(/row:7 total:3 PASS/).waitFor()
  assert.doesNotMatch(await output.innerText(), /FAIL/)
  await click('Stop simulation')
  for (const name of ['Arduino Nano', 'Arduino Mega', 'Raspberry Pi Pico', 'ESP8266 NodeMCU']) {
    await open(new RegExp(name))
    await click('Run simulation')
    await output.getByText(/adc:512 interval_ms:465/).waitFor()
    await click('Add parts')
    await click('On bench')
    await label('Search parts').fill('Rotary Angle')
    await p.locator('.inventoryRows button').first().click()
    await label('Signal level').fill('100')
    await output.getByText(/adc:1023 interval_ms:850/).waitFor()
    await shot(name.replaceAll(' ', '-'))
    await click('Stop simulation')
    console.log(name, 'passed')
  }
  await click('Select board')
  await click('ESP32 DevKitC V4')
  await open(/Arduino Nano/)
  await click('Add parts')
  await click('On bench')
  await label('Search parts').fill('Arduino Nano')
  await p.locator('.inventoryRows button').first().click()
  await click('Use main board')
  await label('Sketch language').selectOption('python')
  await click('Undo circuit change')
  await p.reload()
  await p.getByText(/Arduino Nano · API simulation/).waitFor()
  await click('Run simulation')
  await output.getByText(/adc:512 interval_ms:465/).waitFor()
  await click('Stop simulation')
  assert.deepEqual(errors, [])
  console.log('Chassis, trace export, packages and four controller examples passed')
} catch (e) {
  console.log(e, errors, (await p.locator('body').innerText()).slice(-650))
  await shot('failed')
  throw e
} finally {
  await browser.close()
}
