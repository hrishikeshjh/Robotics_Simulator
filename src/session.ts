import { parseProfile, type Profile } from './profile'
export type Provider = 'github'
export type Session = {
  user: { name: string; email: string; admin: boolean; profile: Profile | null } | null
  cloud?: boolean
  providers: Provider[]
  reason?: 'setup' | 'origin' | 'offline'
}
export async function readSession(signal?: AbortSignal): Promise<Session> {
  const res = await fetch('/api/auth/status', { signal, cache: 'no-store' })
  if (!res.ok) throw Error('Sign-in is currently unavailable.')
  return res.json()
}
export async function accountPost<T>(route: string, body: object): Promise<T> {
  const res = await fetch('/api/auth/' + route, {
    method: 'POST',
    headers: {
      ...(import.meta.env.MODE === 'desktop' ? { 'x-simtronix-client': 'desktop' } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw Error(data?.error || 'Request failed. Please try again.')
  return data
}

// Local guest preferences never carry identity or permissions into a server session.
export const guestKey = 'simtronix.guest.profile'
export function guestProfile() {
  try {
    return parseProfile(JSON.parse(localStorage.getItem(guestKey) ?? 'null'))
  } catch {
    return null
  }
}
