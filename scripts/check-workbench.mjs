// Run against a local dev or preview server. All account and publication
// requests below use a disposable, in-memory store. No real shares are created.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { projectStore } from '../server/projects.ts'
import { readProject, encodeProject } from '../src/project.ts'

const address = process.env.APP || 'http://127.0.0.1:5173/'
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(address).hostname))
const db = new DatabaseSync(':memory:')
const store = await projectStore(db)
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
const vault = async () => {
  await click('Project menu')
  await click('Projects & history')
}
try {
  let id
  await p.route('**/api/auth/projects', async (route) => {
    const input = route.request().postDataJSON()
    const result = await store('test-user', input)
    if (input.op === 'create') id = result.data.id
    await route.fulfill({ status: result.status, json: result.data })
  })
  await p.goto(address)
  await click('Skip tour')
  await vault()
  await click('Examples')
  await p.getByText('Contribute a component example').click()
  await label('Author').fill('Test lab')
  await label('License').fill('ISC')
  await p.getByRole('checkbox', { name: /share this project/ }).check()
  await click('Publish example')
  await p.getByText('Published to this server.').waitFor()
  await label('Find an example').fill('Test lab')
  await p.locator('.exampleRow button').first().click()
  await click('Back')
  await click('Withdraw')
  await p.getByText(/Withdrawn/).waitFor()
  await click('Server')
  await click('Save new project')
  await p.getByText('Saved revision 1').waitFor()
  await click('Close')
  await click('Project menu')
  await label('Project name').fill('Merged bench')
  await click('Project menu')
  const theirs = readProject((await store('test-user', { op: 'open', id })).data.body)
  theirs.code += '\n// External change'
  assert.equal(
    (await store('test-user', { op: 'save', id, revision: 1, body: encodeProject(theirs) })).status,
    200,
  )
  await click('Review v2')
  await click('New revision · Compare')
  await click('Open merged draft')
  await p
    .locator('.cm-content')
    .getByText(/External change/)
    .waitFor()
  await vault()
  await click('Update revision 2')
  await p.getByText('Saved revision 3').waitFor()
  assert.equal(readProject((await store('test-user', { op: 'open', id })).data.body).name, 'Merged bench')
  await click('Examples')
  await p.getByRole('button', { name: /BH1750/ }).click()
  await click('Open local copy')
  await click('Run simulation')
  await p
    .locator('.serial pre')
    .getByText(/lux:720/)
    .waitFor()
  await p.getByTitle('Trace and probe', { exact: true }).first().click()
  await click('Logic')
  await label('Channel 1').selectOption('A4')
  await label('Channel 2').selectOption('A5')
  await label('Decode protocol').selectOption('I²C')
  await p.locator('.decoded').getByText(/0x23/).first().waitFor()
  await click('Stop simulation')
  await vault()
  await click('Examples')
  await p.getByRole('button', { name: /7805/ }).click()
  await click('Open local copy')
  await click('Run simulation')
  const output = p.locator('.serial pre')
  await output.getByText(/output_V:3.30/).waitFor()
  const inspect = async (name) => {
    await click('Add parts')
    await click('On bench')
    await label('Search parts').fill(name)
    await p.locator('.inventoryRows button').first().click()
    await p.locator('.blockInspector').waitFor()
  }
  await inspect('AMS1117')
  await p
    .locator('.blockInspector')
    .getByText(/OUT · 3.30 V/)
    .waitFor()
  await inspect('9V Battery')
  await label('Supply voltage').fill('7')
  await output.getByText(/output_V:0.00/).waitFor()
  await click('Clear monitor')
  await label('Supply voltage').fill('9')
  await output.getByText(/output_V:3.30/).waitFor()
  await click('Stop simulation')
  await vault()
  await click('Examples')
  await p.getByRole('button', { name: /Scanning sonar/ }).click()
  await click('Open local copy')
  await click('Course settings')
  assert.equal(await label('Sonar mount').inputValue(), 'scanner')
  const sonarRange = p.locator('.telemetry strong').first()
  await label('Sonar trim').fill('45')
  await sonarRange.getByText('39 cm', { exact: true }).waitFor()
  await label('Sonar beam width').fill('30')
  await sonarRange.getByText('32 cm', { exact: true }).waitFor()
  await click('Course settings')
  await p.reload()
  await p.locator('.telemetry').getByText(/Sonar · 45°/).waitFor()
  assert.equal(await sonarRange.innerText(), '32 cm')
  await click('Course settings')
  assert.equal(await label('Sonar beam width').inputValue(), '30')
  await label('Sonar trim').fill('0')
  await label('Sonar beam width').fill('0')
  await label('Sonar mount').selectOption('')
  await click('Course settings')
  await click('Run simulation')
  await output.getByText(/No clear side/).waitFor()
  assert.match(await output.innerText(), /left_cm:27 right_cm:27/)
  await click('Stop simulation')
  await click('Course settings')
  await label('Sonar mount').selectOption('scanner')
  await click('Course settings')
  await p.reload()
  await click('Run simulation')
  await output.getByText(/Turning right/).waitFor()
  assert.match(await output.innerText(), /left_cm:23 right_cm:73/)
  await p.locator('.telemetry').getByText(/Sonar · 0°/).waitFor()
  await click('Stop simulation')
  await click('Project menu')
  await click('Clear breadboard')
  await click('Continue')
  await p.reload()
  await p.locator('.cm-content').getByText(/#include <Servo.h>/).waitFor()
  await click('Course settings')
  await label('Sonar angle').waitFor()
  assert.equal(await label('Sonar mount').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Passed sharing, revisions, merge, I²C decoding, regulator recovery and saved sonar mounts and beam widths.')
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(-700))
  throw e
} finally {
  await browser.close()
  db.close()
}
