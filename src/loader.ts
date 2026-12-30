const splash = document.getElementById('splash')!
const root = document.getElementById('root')!
const caption = splash.querySelector('span')!
const minimumMs = 3000
let untilReady: Promise<void>
let slow = false

// Start the timer at a paint, alongside the real data and graphics work.
export function showLoader(message: string) {
  root.inert = true
  caption.textContent = message
  if (!splash.isConnected) document.body.append(splash)
  slow = false
  untilReady = new Promise<void>((resolve) => {
    requestAnimationFrame(() =>
      setTimeout(() => {
        slow = true
        resolve()
      }, minimumMs),
    )
  })
  return untilReady
}

export function progress(_value: number, message: string) {
  if (slow && splash.isConnected) caption.textContent = message
}

export async function finishLoading() {
  const current = untilReady
  await current
  if (current !== untilReady) return
  splash.remove()
  root.inert = false
}

export function loadingFailed(message: string) {
  const retry = document.createElement('button')
  retry.textContent = 'Reload Simtronix'
  retry.onclick = () => location.reload()
  splash.replaceChildren(message, retry)
}
