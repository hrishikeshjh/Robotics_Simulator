import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Check, ChevronLeft, ChevronRight, RefreshCw, ShieldCheck, LogOut } from 'lucide-react'
import { supabaseOrigin } from './cloudOrigin'
import { finishLoading, showLoader } from './loader'
import { enterBench } from './welcome'
import { Engineer } from './Engineer'
import { Logo } from './ProviderLogo'
import { goals, levels, mascots, parseProfile, type Profile } from './profile'
import { accountPost, guestKey, guestProfile, readSession, type Session } from './session'
import '@fontsource-variable/inter'
import './portal.css'

const page = location.pathname
const userHome = '/?bench=1'
const onboarding = new URLSearchParams(location.search).has('welcome')
const failed = new URLSearchParams(location.search).has('signin')
type Member = NonNullable<Session['user']>
const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.')
function Brand() {
  return (
    <div className="brand">
      <img src="/simtronix.svg" alt="Simtronix" />
    </div>
  )
}

function Login({ session }: { session: Session }) {
  const [busy, start] = useState(false)
  const [error, warn] = useState(failed ? 'Sign-in was cancelled or failed. Try again with GitHub.' : '')
  async function login() {
    const provider = 'github'
    start(true)
    const transition = showLoader('Connecting to GitHub…')
    warn('')
    try {
      const result = await accountPost<{ url: string }>('sign-in/social', {
        provider,
        callbackURL: '/profile?welcome=1',
        errorCallbackURL: '/login?signin=failed',
      })
      const destination = new URL(result.url)
      if (
        session.cloud
          ? destination.origin !== supabaseOrigin ||
            destination.pathname !== '/auth/v1/authorize' ||
            destination.searchParams.get('provider') !== provider
          : destination.origin !== 'https://github.com'
      )
        throw Error()
      await transition
      location.assign(destination.href)
    } catch {
      await finishLoading()
      warn('Could not start sign-in. Please try again.')
      start(false)
    }
  }
  return (
    <section className="login">
      <Brand />
      <article>
        <h1>{session.user ? 'Welcome back' : 'Sign in to Simtronix'}</h1>
        <p>
          {session.user?.email ||
            (session.cloud
              ? 'Sign in to keep your profile across devices. Circuits stay in this browser.'
              : 'Save circuits to your account and pick up your projects on another device.')}
        </p>
        {session.user ? (
          <>
            <a className="primary" href="/profile?welcome=1">
              {session.user.profile ? 'Open workbench' : 'Set up your profile'} <ArrowRight />
            </a>
            <a className="action" href="/profile">
              Edit profile
            </a>
            {session.user.admin && (
              <a className="action" href="/admin">
                Administration
              </a>
            )}
          </>
        ) : (
          <>
            <button
              className="primary github"
              onClick={login}
              disabled={busy || !session.providers.includes('github')}
            >
              <Logo />
              {busy ? 'Connecting…' : 'Continue with GitHub'}
              {!session.providers.includes('github') && <small>Unavailable</small>}
            </button>
            {!session.providers.length && (
              <p role="status">
                {session.reason === 'setup'
                  ? session.cloud
                    ? 'GitHub sign-in is being set up. Please try again later.'
                    : 'This server needs GitHub credentials to enable sign-in.'
                  : session.reason === 'origin'
                    ? 'Open the configured sign-in address to connect an account.'
                    : 'The sign-in service is offline. Try again later.'}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </article>
      <details>
        <summary>Where are my projects saved?</summary>
        <p>
          Autosave stays in this browser, even after sign-out. Choose Projects & history in the workbench to
          {session.cloud ? ' export a file.' : ' save a server copy or export a file.'}
        </p>
      </details>
      <details>
        <summary>Do I need a board or a college email?</summary>
        <p>
          No. Sign in with GitHub and use the virtual Arduino in your browser. College details are optional.
        </p>
      </details>
      <details>
        <summary>How do I start learning?</summary>
        <p>
          Choose your mascot, then follow the steps to make your first LED blink. You can repeat the build
          from Settings.
        </p>
      </details>
    </section>
  )
}

function Setup({ user, preview }: { user: Member | null; preview: (kit: Profile['mascot']) => void }) {
  const [existing] = useState(() => (user ? user.profile : guestProfile()))
  const [profile, update] = useState<Profile>(
    existing ?? {
      displayName: user?.name.slice(0, 50) || '',
      college: '',
      experience: '',
      goal: '',
      mascot: 'Spark',
    },
  )
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function save(op: 'save' | 'remove') {
    if (
      op === 'remove' &&
      !confirm('Remove your profile details and mascot? This keeps your account and projects.')
    )
      return
    wait(true)
    warn('')
    try {
      const data = op === 'save' ? parseProfile(profile) : undefined
      if (user) await accountPost('profile', { op, email: user.email, profile: data })
      else if (data) localStorage.setItem(guestKey, JSON.stringify(data))
      else localStorage.removeItem(guestKey)
      if (user && data) await enterBench(user.email, data.mascot, !existing)
      else location.replace(userHome)
    } catch (err) {
      warn(errorText(err))
      wait(false)
    }
  }
  return (
    <section className="setup">
      <Brand />
      <article>
        <h1>{existing ? 'Edit your profile' : 'Set up your profile'}</h1>
        <p>
          {user
            ? existing
              ? user.email
              : 'Pick a companion and a display name for your first circuit.'
            : 'Guest profile · Saved only in this browser. Anyone using this browser can see it.'}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save('save')
          }}
        >
          <fieldset>
            <legend>Choose your mascot</legend>
            <div className="avatars">
              {mascots.map((kit) => (
                <button
                  type="button"
                  aria-pressed={kit === profile.mascot}
                  key={kit}
                  onClick={() => {
                    update({ ...profile, mascot: kit })
                    preview(kit)
                  }}
                >
                  <Engineer kit={kit} portrait />
                  {kit}
                  {kit === profile.mascot && <Check size={15} />}
                </button>
              ))}
            </div>
          </fieldset>
          <label>
            Display name
            <input
              autoComplete="nickname"
              required
              maxLength={50}
              value={profile.displayName}
              onChange={(e) => update({ ...profile, displayName: e.target.value })}
            />
          </label>
          <details className="extraProfile">
            <summary>
              More about you <span>(optional)</span>
            </summary>
            <label>
              Where do you study or work?
              <input
                placeholder="College, school or organisation"
                autoComplete="organization"
                maxLength={100}
                value={profile.college}
                onChange={(e) => update({ ...profile, college: e.target.value })}
              />
            </label>
            <label>
              How much robotics experience do you have?
              <select
                value={profile.experience}
                onChange={(e) => update({ ...profile, experience: e.target.value as Profile['experience'] })}
              >
                <option value="">Prefer not to say</option>
                {levels.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              What would you like to do first?
              <select
                value={profile.goal}
                onChange={(e) => update({ ...profile, goal: e.target.value as Profile['goal'] })}
              >
                <option value="">Still exploring</option>
                {goals.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </details>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : user && !existing ? 'Build my first circuit' : 'Save and open workbench'}{' '}
            <ArrowRight size={18} />
          </button>
        </form>
        {existing && (
          <div className="links">
            <a href={userHome}>Cancel</a>
            <button disabled={busy} onClick={() => save('remove')}>
              Remove profile details
            </button>
          </div>
        )}
      </article>
    </section>
  )
}

type Overview = {
  counts: Record<string, number>
  more: boolean
  users: { id: string; name: string; email: string; admin: boolean; sessions: number; projects: number }[]
}
function Admin() {
  const [data, set] = useState<Overview>()
  const [query, search] = useState('')
  const [filter, change] = useState({ query: '', page: 0 })
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [notice, notify] = useState('')
  useEffect(() => {
    let active = true
    set(undefined)
    warn('')
    accountPost<Overview>('admin', { op: 'overview', ...filter })
      .then((d) => {
        if (active) set(d)
      })
      .catch((e) => {
        if (active) warn(errorText(e))
      })
    return () => {
      active = false
    }
  }, [filter])
  async function revoke(user: Overview['users'][number]) {
    if (!confirm('Sign ' + user.email + ' out of every device? Their projects will be kept.')) return
    wait(true)
    notify('')
    try {
      const result = await accountPost<{ revoked: number }>('admin', { op: 'revoke', id: user.id })
      notify('Sessions revoked for ' + user.email + ' (' + result.revoked + ').')
      change({ ...filter })
    } catch (e) {
      warn(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <main className="admin">
      <nav>
        <Brand />
        <a href={userHome}>
          Workbench <ArrowRight size={18} />
        </a>
      </nav>
      <h1>Administration</h1>
      <p>Manage access to Simtronix. Private projects and profile answers stay out of this view.</p>
      <div className="metrics">
        {['users', 'sessions', 'projects', 'examples'].map((key) => (
          <div key={key}>
            {key === 'sessions' ? 'Active sessions' : key}
            <strong>{data?.counts[key] ?? '—'}</strong>
          </div>
        ))}
      </div>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault()
          change({ query, page: 0 })
          notify('')
        }}
      >
        <input
          type="search"
          aria-label="Find users"
          value={query}
          maxLength={100}
          placeholder="Name or email"
          onChange={(e) => search(e.target.value)}
        />
        <button className="primary" disabled={busy}>
          Search
        </button>
        <button type="button" aria-label="Refresh" onClick={() => change({ ...filter })}>
          <RefreshCw size={18} />
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {data ? (
        <>
          <div className="users">
            {data.users.map((u) => (
              <div className="member" key={u.id}>
                <div>
                  <strong>
                    {u.name} {u.admin && <ShieldCheck size={17} aria-label="Administrator" />}
                  </strong>
                  <span>{u.email}</span>
                </div>
                <span>
                  {u.projects} {u.projects === 1 ? 'project' : 'projects'}
                </span>
                <span>
                  {u.sessions} {u.sessions === 1 ? 'session' : 'sessions'}
                </span>
                <button disabled={busy || !u.sessions || u.admin} onClick={() => revoke(u)}>
                  <LogOut size={16} /> Revoke sessions
                </button>
              </div>
            ))}
            {!data.users.length && <p>No matching users.</p>}
          </div>
          <div className="pages">
            <button
              aria-label="Previous page"
              disabled={busy || !filter.page}
              onClick={() => change({ ...filter, page: filter.page - 1 })}
            >
              <ChevronLeft />
            </button>
            Page {filter.page + 1}
            <button
              aria-label="Next page"
              disabled={busy || !data.more}
              onClick={() => change({ ...filter, page: filter.page + 1 })}
            >
              <ChevronRight />
            </button>
          </div>
        </>
      ) : (
        !error && <p>Loading users…</p>
      )}
    </main>
  )
}
function Portal() {
  const [session, set] = useState<Session>()
  const [preview, setPreview] = useState<Profile['mascot']>()
  useEffect(() => {
    const controller = new AbortController()
    readSession(controller.signal)
      .then((s) => {
        if (page === '/profile' && onboarding && s.user?.profile) {
          return enterBench(s.user.email, s.user.profile.mascot)
        }
        if (page === '/profile') setPreview((s.user ? s.user.profile : guestProfile())?.mascot)
        set(s)
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ user: null, providers: [], reason: 'offline' })
      })
    return () => {
      controller.abort()
    }
  }, [])
  useEffect(() => {
    if (session) void finishLoading()
  }, [session])
  if (!session) return null
  const user = session.user
  if (page === '/admin' && user?.admin) return <Admin />
  return (
    <main className="gate">
      <div className="illustration">
        <div className="blueprint">
          <Engineer kit={preview ?? user?.profile?.mascot} />
        </div>
        <div className="caption">
          <strong>Make your first LED blink.</strong>
          <p>Connect each part and run the code with your mascot by your side.</p>
        </div>
      </div>
      {page === '/login' ? (
        <Login session={session} />
      ) : page === '/profile' &&
        (user || (new URLSearchParams(location.search).get('guest') === '1' && guestProfile())) ? (
        <Setup user={user} preview={setPreview} />
      ) : (
        <section className="center">
          <Brand />
          <h1>{user ? 'Administrator access required' : 'Sign in to continue'}</h1>
          <a className="primary" href={user ? userHome : '/login'}>
            {user ? 'Return to workbench' : 'Sign in'} <ArrowRight size={17} />
          </a>
        </section>
      )}
    </main>
  )
}
document.title =
  ({ '/login': 'Sign in', '/profile': 'Your profile', '/admin': 'Administration' }[page] || 'Account') +
  ' · Simtronix'
createRoot(document.getElementById('root')!).render(<Portal />)
