import { mascots, type Profile } from './profile'

export type Welcome = { key: string; kit: Profile['mascot']; step: number }
const pending = 'simtronix.firstCircuit.v1'
export function rememberWelcome(value: Welcome | null) {
  try {
    if (value) sessionStorage.setItem(pending, JSON.stringify(value))
    else sessionStorage.removeItem(pending)
  } catch {
    /* The URL still starts the lesson if storage is blocked. */
  }
}

export async function enterBench(email: string, kit: Profile['mascot'], firstProfile = false) {
  // A guest visit must never count as this account's first lesson. Avoid storing emails.
  if (!crypto.subtle) {
    rememberWelcome({ key: '', kit, step: 0 })
    location.replace('/?bench=1&intro=1')
    return
  }
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.toLowerCase()))
  const key = pending + '.' + Array.from(new Uint8Array(bytes)).join('-')
  try {
    if (!firstProfile && localStorage.getItem(key) === 'done') {
      rememberWelcome(null)
      location.replace('/?bench=1')
      return
    }
  } catch {
    /* Continue without persistence. */
  }
  const current = readWelcome()
  rememberWelcome({ key, kit, step: current?.key === key ? current.step : 0 })
  location.replace('/?bench=1&intro=1')
}

export function readWelcome(): Welcome | null {
  if (/^#(project|copy)=/.test(location.hash)) return null
  try {
    const data = JSON.parse(sessionStorage.getItem(pending) ?? 'null')
    if (
      data &&
      typeof data.key === 'string' &&
      (data.key.startsWith(pending + '.') || data.key === '') &&
      mascots.includes(data.kit) &&
      Number.isInteger(data.step)
    )
      return data
  } catch {
    /* Invalid or unavailable storage. */
  }
  return new URLSearchParams(location.search).has('intro') ? { key: '', kit: 'Spark', step: 0 } : null
}

export function completeWelcome(key: string) {
  rememberWelcome(null)
  try {
    if (key) localStorage.setItem(key, 'done')
    localStorage.setItem('flux.tour.v1', 'done')
    sessionStorage.removeItem('simtronix.tour.step')
  } catch {
    /* Keep the bench usable without storage. */
  }
  const url = new URL(location.href)
  url.searchParams.delete('intro')
  history.replaceState(null, '', url)
}
