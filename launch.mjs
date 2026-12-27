import { createServer } from 'vite'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Keep the launcher on the same origin across restarts so local projects persist.
const port = 5173
const url = 'http://127.0.0.1:' + port + '/'
let server
try {
  const res = await fetch(url, { signal: AbortSignal.timeout(900) })
  if (!(await res.text()).includes('Simtronix — Robotics Simulator')) throw new Error('Port in use')
} catch {
  server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true } })
  await server.listen()
}
const env = { ...process.env }
const intel = '/usr/share/vulkan/icd.d/intel_icd.json'
if (
  !env.VK_DRIVER_FILES &&
  existsSync(intel) &&
  existsSync('/proc/driver/nvidia') &&
  existsSync('/dev/dri/by-path/pci-0000:00:02.0-render')
) {
  // Hybrid Linux laptops may allocate the compositor and WebGPU surfaces on separate GPUs.
  env.VK_DRIVER_FILES = intel
}
// Preserve the existing Chrome profile and its autosaved projects.
const profile = join(env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'flux-simulator', 'browser')
console.log('Opening Simtronix at ' + url + ' · Projects are saved in the dedicated Simtronix browser profile.')
const browser = spawn(
  env.CHROME_BIN || 'google-chrome',
  [
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-features=Vulkan',
    '--app=' + url,
  ],
  { env, stdio: 'ignore' },
)
browser.on('error', (error) => console.error(error.message + ' — open ' + url + ' in a WebGPU browser.'))
if (server) server.printUrls()
