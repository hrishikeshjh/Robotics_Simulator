import { readFile } from 'node:fs/promises'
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
const inspect = async (name) => {
  await click('Add parts')
  await click('On bench')
  await label('Search parts').fill(name)
  await p.locator('.inventoryRows button').first().click()
}
try {
  await p.route('**/api/auth/projects', (r) => r.fulfill({ json: { items: [] } }))
  await p.goto(address)
  await click('Skip tour')
  assert.match(await p.title(), /Simtronix/)
  assert.equal(new URL(p.url()).origin, new URL(address).origin)
  assert.equal(await p.locator('vite-error-overlay').count(), 0)
  await open(/Rover measurement run/)
  await click('Run simulation')
  await output.getByText(/Pause and compare the trace/).waitFor()
  await click('Pause simulation')
  await shot('rover-bench')
  await click('Serial plotter')
  const source = label('Plot source')
  await source.selectOption('voltage')
  const graph = p.locator('.serialPlot svg[role="slider"]')
  await graph.click({ position: { x: 175, y: 10 } })
  const initial = Number(await graph.getAttribute('aria-valuenow'))
  await graph.press('ArrowRight')
  const index = Number(await graph.getAttribute('aria-valuenow'))
  assert.equal(index, initial + 1)
  const download = p.waitForEvent('download')
  await p.locator('.serialPlot a').click()
  const csv = await readFile(await (await download).path(), 'utf8')
  const [header, ...rows] = csv
    .trim()
    .split('\n')
    .map((row) => row.split(','))
  assert.deepEqual(header.slice(-2), ['x', 'z'])
  const volts = rows.map((row) => Number(row[header.indexOf('voltage')]))
  assert.ok(Math.min(...volts) < volts.at(-1) - 0.05, 'pack recovers after motor cutoff')
  for (const [mode, key] of [
    ['voltage', 'voltage'],
    ['current', 'amps'],
    ['range', 'range'],
    ['velocity', 'velocity'],
    ['position', 'x'],
  ]) {
    await source.selectOption(mode)
    const reading = await graph.getAttribute('aria-valuetext')
    assert.equal(Number(await graph.getAttribute('aria-valuenow')), index)
    assert.ok(reading.startsWith(rows[index][0] + ' ms, ' + key + ' '), reading)
    assert.ok(
      Math.abs(Number(reading.split(', ')[1].split(' ')[1]) - Number(rows[index][header.indexOf(key)])) <
        0.01,
    )
    if (mode === 'voltage') await shot('voltage-cursor')
  }
  await p.setViewportSize({ width: 390, height: 844 })
  const box = await graph.boundingBox()
  assert.ok(box && box.height >= 48 && box.x + box.width <= 390, 'plot remains usable on a phone')
  await graph.click({ position: { x: box.width * 0.6, y: box.height / 2 } })
  assert.ok(Number(await graph.getAttribute('aria-valuenow')) > index)
  await shot('position-compact')
  await p.setViewportSize({ width: 1440, height: 900 })
  await click('Latest')
  assert.equal(Number(await graph.getAttribute('aria-valuenow')), rows.length - 1)
  await click('Serial plotter')
  await click('Stop simulation')
  await open(/VL53L0X · Wire/)
  await click('Run simulation')
  await output.getByText(/bytes 1 194/).waitFor()
  await inspect('VL53L0X')
  await label('Range · mm').fill('1000')
  await output.getByText(/bytes 3 232/).waitFor()
  await click('Stop simulation')
  await open(/ST7735/)
  await click('Run simulation')
  await inspect('ST7735')
  await p.waitForFunction(
    () =>
      document.querySelector('.portView canvas')?.getContext('2d').getImageData(1, 1, 1, 1).data[3] === 255,
  )
  await shot('port-screen')
  await click('Stop simulation')
  await open(/DS18B20/)
  await click('Run simulation')
  await output.getByText(/sample:23.0000/).waitFor()
  await inspect('DS18B20')
  await label('Temperature (°C)').fill('38.5')
  await output.getByText(/sample:38.5000/).waitFor()
  await shot('port-sensor')
  await click('Stop simulation')
  await open(/HC-05/)
  await click('Run simulation')
  await inspect('HC-05')
  await label('Note').fill('Ready')
  await click('Send to sketch')
  await p.locator('.portView pre').getByText('Ready').waitFor()
  await shot('port-radio')
  await click('Stop simulation')
  for (const title of ['ESP32-C3', 'ESP32-S3', 'ESP32-C6', 'Arduino UNO', 'ESP32 DevKitC']) {
    await open(new RegExp(title + ' · ADC blink'))
    await click('Run simulation')
    await output.getByText(/adc:512 interval_ms:465/).waitFor()
    await click('Stop simulation')
  }
  await open(/RC charge and discharge/)
  await click('Run simulation')
  await output.getByText(/tap_V:3.16/).waitFor()
  await click('Serial plotter')
  await p.locator('.serialPlot svg polyline').first().waitFor()
  await shot('rc-wave')
  await click('Stop simulation')
  await click('Serial plotter')
  await open(/Motor winding lab/)
  await click('Run simulation')
  await output.getByText(/winding_V:-0.70/).waitFor()
  await inspect('Motor winding')
  await label('Flyback diode (0 off, 1 on)').fill('0')
  await output.getByText(/winding_V:-24.00/).waitFor()
  await click('Stop simulation')
  assert.deepEqual(errors, [])
  console.log(
    'Verified rover plots, cursor and CSV, live I²C range, TFT pixels, sensor changes, radio, controllers, RC plots and flyback.',
  )
} catch (e) {
  await shot('module-error')
  console.error((await p.locator('body').innerText()).slice(-620))
  throw e
} finally {
  await browser.close()
}
