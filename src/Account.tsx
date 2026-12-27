import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, LogOut, X, ExternalLink, ChevronRight } from 'lucide-react'

const names = { google: 'Google', github: 'GitHub' }
type Provider = keyof typeof names
type Session = {
  user: { name: string; email: string } | null
  providers: Provider[]
  reason?: 'setup' | 'origin' | 'offline'
}
function Logo({ provider }: { provider: Provider }) {
  return provider === 'google' ? (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.94-6.16-4.55H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path fill="#FBBC05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86Z" />
      <path
        fill="#EA4335"
        d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.57 10.57 0 0 0 12 1a11 11 0 0 0-9.82 6.07l3.66 2.84C6.71 7.3 9.14 5.36 12 5.36Z"
      />
    </svg>
  ) : (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.49c-2.23.49-2.7-.94-2.7-.94-.36-.93-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.22.83 1.22.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.22 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.88 3.74-3.66 3.94.29.25.54.74.54 1.5v2.18c0 .21.15.46.55.38A8 8 0 0 0 8 0Z" />
    </svg>
  )
}

async function readSession(signal?: AbortSignal): Promise<Session> {
  const res = await fetch('/api/auth/status', { signal, cache: 'no-store' })
  if (!res.ok) throw Error()
  return res.json()
}

export function Account({
  onOpen,
  running,
  saved,
}: {
  onOpen: () => void
  running: boolean
  saved: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [session, setSession] = useState<Session>()
  const [busy, setBusy] = useState<Provider | 'logout' | null>(null)
  const [error, setError] = useState('')
  const [details, setDetails] = useState<Provider | null>(null)
  const user = session?.user
  function open() {
    onOpen()
    setDetails(null)
    setError('')
    dialog.current?.showModal()
  }
  useEffect(() => {
    let controller: AbortController
    function refresh() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      readSession(signal)
        .then((data) => {
          if (!signal.aborted) setSession(data)
        })
        .catch(() => {
          if (!signal.aborted) setSession({ providers: [], user: null, reason: 'offline' })
        })
    }
    refresh()
    const params = new URLSearchParams(location.search)
    if (params.get('signin') === 'failed') {
      history.replaceState(null, '', location.pathname)
      setError('Sign-in was canceled or could not be completed. Your local projects are safe.')
      dialog.current?.showModal()
    }
    function returned() {
      setBusy(null)
      refresh()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', returned)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', returned)
    }
  }, [])
  async function authenticate(action: Provider | 'logout') {
    setError('')
    if (action !== 'logout' && !session?.providers.includes(action)) {
      setDetails((current) => (current === action ? null : action))
      return
    }
    setBusy(action)
    try {
      const logout = action === 'logout'
      const res = await fetch('/api/auth/' + (logout ? 'sign-out' : 'sign-in/social'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          logout ? {} : { provider: action, callbackURL: '/', errorCallbackURL: '/?signin=failed' },
        ),
      })
      if (!res.ok) throw Error()
      if (logout) {
        setSession(await readSession())
        dialog.current?.close()
        setBusy(null)
        return
      }
      const url = new URL((await res.json()).url)
      if (url.origin !== (action === 'google' ? 'https://accounts.google.com' : 'https://github.com'))
        throw Error()
      location.assign(url.href)
    } catch {
      setError(
        action === 'logout'
          ? 'Could not sign out. Please retry.'
          : 'Could not start sign-in. Check the server configuration and try again.',
      )
      setBusy(null)
    }
  }
  const title = user ? 'Your account' : 'Sign in'
  return (
    <>
      <button
        className={'accountBtn' + (user ? ' signedIn' : '')}
        title={title}
        aria-label={title}
        onClick={open}
      >
        {user ? (
          <strong>{user.name.slice(0, 1).toUpperCase() || user.email.slice(0, 1).toUpperCase()}</strong>
        ) : (
          <>
            <CircleUserRound size={19} />
            <span>Sign in</span>
          </>
        )}
      </button>
      <dialog
        className="accountDialog"
        ref={dialog}
        aria-labelledby="account-heading"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <button className="cornerClose" aria-label="Close account" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
          <img src="/sim-cube.svg" alt="" width="44" height="44" />
          <h2 id="account-heading">{user ? user.name : 'Sign in to Simtronix'}</h2>
          {user && <div className="identity">{user.email}</div>}
          <p>Circuits and sketches stay in this browser. Signing in doesn’t sync them across devices.</p>
          {error && (
            <p className="accountError" role="alert">
              {error}
            </p>
          )}
          {user ? (
            <button className="provider" disabled={!!busy} onClick={() => authenticate('logout')}>
              <LogOut size={18} />
              Sign out
            </button>
          ) : (
            <>
              {running && <p>Continuing to a provider will stop this run.</p>}
              {!saved && (
                <p className="accountError">
                  Export your project before signing in. Local autosave is unavailable.
                </p>
              )}
              {(['google', 'github'] as const).map((id) => {
                const ready = session?.providers.includes(id)
                return (
                  <button
                    key={id}
                    className="provider"
                    disabled={!session || !!busy || (!saved && ready)}
                    onClick={() => authenticate(id)}
                    aria-expanded={ready ? undefined : details === id}
                  >
                    <Logo provider={id} />
                    {busy === id
                      ? 'Connecting…'
                      : session && !ready
                        ? names[id] + ' sign-in'
                        : 'Continue with ' + names[id]}
                    {session && !ready && <ChevronRight size={16} />}
                  </button>
                )
              })}
              {session?.reason === 'offline' ? (
                <p role="status">The account service is offline. You can still use the workbench.</p>
              ) : session?.reason === 'origin' ? (
                <p role="status">Open the simulator at the address configured for sign-in.</p>
              ) : (
                session &&
                session.providers.length < 2 && (
                  <small>
                    {session.providers.length
                      ? 'One provider needs setup.'
                      : 'Sign-in needs a one-time setup on this server.'}
                  </small>
                )
              )}
              {details && session?.reason !== 'offline' && session?.reason !== 'origin' && (
                <div className="setupDetails">
                  Register this callback with {names[details]} and add the client credentials to the server.
                  <code>
                    {location.origin}/api/auth/callback/{details}
                  </code>
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href="https://github.com/hrishikeshjh/Robotics_Simulator/blob/main/README.md#sign-in"
                  >
                    Setup instructions <ExternalLink size={13} />
                  </a>
                </div>
              )}
              <button className="guest" onClick={() => dialog.current?.close()}>
                Continue as guest
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  )
}
