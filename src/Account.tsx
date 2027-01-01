import { desktop } from './desktop'
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, LogOut, X, Shield, UserRound } from 'lucide-react'
import { accountPost, guestProfile, readSession, type Session } from './session'
import { Engineer } from './Engineer'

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
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const user = session?.user
  const [guest] = useState(() => desktop ? null : guestProfile())
  const profile = user ? user.profile : guest
  const title = user ? 'Your account' : guest ? 'Guest profile' : 'Sign in'
  useEffect(() => {
    let controller: AbortController
    function refresh() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      readSession(signal)
        .then((s) => {
          if (!signal.aborted) setSession(s)
        })
        .catch(() => {
          if (!signal.aborted) setSession({ providers: [], user: null, reason: 'offline' })
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  async function logout() {
    setBusy(true)
    try {
      await accountPost('sign-out', {})
      if (!desktop) location.replace('/login')
    } catch {
      warn('Could not sign out. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  const canLeave = saved && !running
  return (
    <>
      <button
        className={'accountBtn' + (user || guest ? ' signedIn' : '')}
        title={title}
        aria-label={title}
        onClick={() => {
          onOpen()
          warn('')
          if (!user && !guest && canLeave) location.assign('/login')
          else dialog.current?.showModal()
        }}
      >
        {user || guest ? (
          <Engineer portrait kit={profile?.mascot} />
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
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
      >
        <div>
          <button className="cornerClose" aria-label="Close account" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
          <Engineer portrait kit={profile?.mascot} />
          <h2 id="account-heading">{profile?.displayName || user?.name || 'Sign in to Simtronix'}</h2>
          {user && <div className="identity">{user.email}</div>}
          <p>
            {!saved
              ? 'Export your work before leaving. Local saving is unavailable.'
              : running
                ? 'Stop the simulation before leaving this page.'
                : session?.cloud
                  ? 'Your projects are saved locally for this account. Export a file to move a project to another device.'
                  : 'Use Projects & history to save a server copy. Local sketches stay on this device after sign-out.'}
          </p>
          {error && <p role="alert">{error}</p>}
          {canLeave && (
            <button className="provider" onClick={() => location.assign(user ? '/profile' : '/login')}>
              <UserRound size={18} />
              {user ? 'Edit profile' : 'Sign in'}
            </button>
          )}
          {canLeave && !user && guest && (
            <button className="provider" onClick={() => location.assign('/profile?guest=1')}>
              <UserRound size={18} /> Edit local profile
            </button>
          )}
          {!desktop && canLeave && user?.admin && (
            <button className="provider" onClick={() => location.assign('/admin')}>
              <Shield size={18} />
              Administration
            </button>
          )}
          {user && (
            <button className="provider" disabled={busy} onClick={logout}>
              <LogOut size={18} />
              Sign out
            </button>
          )}
        </div>
      </dialog>
    </>
  )
}
