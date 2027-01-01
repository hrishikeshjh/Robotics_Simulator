import { desktop, browserCompiler } from './desktop'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X, Copy, History, Cloud, Link, Boxes } from 'lucide-react'
import { encodeProject, readProject, type Project } from './project'
import {
  snapshots,
  preserveBeforeOpen,
  saveSnapshot,
  compare,
  portable,
  unpack,
  type Snapshot,
} from './snapshots'
import { mergeProject } from './merge'
import { ComponentManager } from './ComponentManager'
import { Examples } from './Examples'
import { request } from './projectApi'
import type { Remote, Result } from './projectApi'
export type { Remote } from './projectApi'
import './vault.css'
export function useRevision(remote?: Remote) {
  const [last, setLast] = useState<{ source: Remote; revision: number | null }>()
  useEffect(() => {
    if (!remote?.edit) return
    let active = true
    let waiting = false
    async function check() {
      if (!remote || document.hidden || waiting) return
      waiting = true
      try {
        const { revision } = await request('revision', { id: remote.id, token: remote.token })
        if (active) setLast({ source: remote, revision })
      } catch {
        if (active) setLast({ source: remote, revision: null })
      } finally {
        waiting = false
      }
    }
    const timer = setInterval(check, 5000)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [remote])
  return last && last.source === remote ? last.revision : undefined
}
export function Vault({
  imported,
  newer,
  project,
  open,
  close,
  remote,
  connect,
  incoming,
}: {
  imported?: Project
  newer: boolean
  project: Project
  open: (p: Project) => void
  close: () => void
  remote?: Remote
  connect: (remote?: Remote) => void
  incoming: string
}) {
  const [tab, setTab] = useState(!browserCompiler && (remote || incoming.startsWith('#project=')) ? 'Server' : 'Device')
  const [name, setName] = useState(project.name)
  const [local, list] = useState<Snapshot[]>([])
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const matches = query ? local.filter((item) => item.title.toLowerCase().includes(query)) : local
  const [items, server] = useState<Result['items']>([])
  const [versions, revisions] = useState<number[]>([])
  const [note, notify] = useState(''),
    [link, share] = useState('')
  const [preview, show] = useState<{ next: Project; remote?: Remote } | undefined>(
    imported ? { next: imported } : undefined,
  )
  const [pending, busy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  async function run(task: () => Promise<void>) {
    busy(true)
    notify('')
    try {
      await task()
    } catch (e) {
      notify((e as Error).message || 'Could not load project.')
    } finally {
      busy(false)
    }
  }
  async function load(params: { id?: string; token?: string }) {
    const data = await request('open', { id: params.id, token: params.token })
    show({
      next: readProject(data.body!),
      remote: {
        id: data.id,
        revision: data.revision,
        token: params.token,
        base: data.body,
        owner: data.owner,
        edit: data.edit,
      },
    })
  }
  useEffect(() => {
    void run(async () => {
      if (incoming.startsWith('#copy=')) show({ next: await unpack(incoming) })
      else if (incoming.startsWith('#project=')) await load({ token: incoming.slice(9) })
      list(await snapshots())
    })
  }, [])
  useEffect(() => {
    if (tab !== 'Server' || incoming) return
    let alive = true
    request('list')
      .then((data) => {
        if (alive) server(data.items)
      })
      .catch(() => {
        if (alive)
          notify('Sign in to save private projects on this server. Guest snapshots work on this device.')
      })
    return () => {
      alive = false
    }
  }, [tab, remote])
  async function save(create: boolean) {
    const data = await request(create ? 'create' : 'save', {
      ...(!create ? { id: remote?.id, token: remote?.token, revision: remote?.revision } : {}),
      body: encodeProject(project),
    })
    connect({
      id: data.id,
      revision: data.revision,
      owner: create || !!remote?.owner,
      base: encodeProject(project),
      edit: true,
      token: create ? undefined : remote?.token,
    })
    share('')
    notify('Saved revision ' + data.revision)
  }
  async function invite(edit: boolean) {
    const data = await request('invite', { id: remote!.id, edit })
    share(location.origin + location.pathname + '#project=' + data.token)
    notify(
      edit
        ? 'Anyone signed in with this link can update this project.'
        : 'Anyone with this link can open a copy.',
    )
  }
  const merge =
    remote?.base &&
    preview?.remote?.edit &&
    preview.remote.id === remote.id &&
    preview.remote.revision > remote.revision
      ? mergeProject(readProject(remote.base), project, preview.next)
      : undefined
  async function switchTo(next: Project) {
    await preserveBeforeOpen(project, next)
    open(next)
    connect(preview?.remote?.edit ? preview.remote : undefined)
    close()
  }
  const diff = preview && compare(project, preview.next)
  return (
    <dialog
      className="shade projectDialog"
      ref={dialog}
      aria-label="Projects and history"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) close()
      }}
      onClick={(event) => {
        if (!pending && event.target === event.currentTarget) close()
      }}
    >
      <section className="vault">
        <div className="row">
          <b>Projects &amp; history</b>
          <button aria-label="Close" disabled={pending} onClick={close}>
            <X />
          </button>
        </div>
        <fieldset disabled={pending}>
          {preview && diff ? (
            <div className="vaultPreview">
              <b className="previewName">{preview.next.name}</b>
              <div className="previewTarget">
                {preview.next.circuit.target === 'esp32' ? 'ESP32' : 'Arduino Uno'} ·{' '}
                {preview.next.language === 'python' ? 'MicroPython' : 'Arduino C++'}
              </div>
              <p>Compared with {project.name}</p>
              <dl className="projectDiff">
                <div><dt>Lines differing</dt><dd>{diff.lines}</dd></div>
                <div><dt>Parts added</dt><dd>{diff.added}</dd></div>
                <div><dt>Parts removed</dt><dd>{diff.removed}</dd></div>
                <div><dt>Parts changed</dt><dd>{diff.changed}</dd></div>
              </dl>
              {diff.course && <p>Rover course changed.</p>}
              {preview.next.circuit.blocks?.some((b) => b.component) && (
                <ComponentManager
                  shared={preview.next.circuit.blocks.flatMap((b) => (b.component ? [b.component] : []))}
                />
              )}
              <pre>{preview.next.language === 'python' ? preview.next.python : preview.next.code}</pre>
              <p>
                Opening saves a local snapshot of your work and any other board project it replaces.
                Review the code before running it.
              </p>
              {merge && (
                <p role="status">
                  {merge.project
                    ? 'Edits are independent. Open the merged draft to review both sets of changes before saving a new revision.'
                    : 'Overlapping edits to ' +
                      merge.conflicts.join(', ') +
                      '. Your local work will be kept in a snapshot if you open the server version.'}
                </p>
              )}
              <div className="vaultActions">
                <button onClick={imported ? close : () => show(undefined)}>
                  {imported ? 'Cancel import' : 'Back'}
                </button>
                {merge?.project && (
                  <button className="primary" onClick={() => run(() => switchTo(merge.project!))}>
                    Open merged draft
                  </button>
                )}
                <button
                  className={merge?.project ? '' : 'primary'}
                  onClick={() => run(() => switchTo(preview.next))}
                >
                  {preview.remote?.edit ? 'Open for editing' : 'Open local copy'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="vaultTabs">
                {(desktop ? ['Device','Examples'] : browserCompiler ? ['Device', 'Share', 'Examples'] : ['Device', 'Server', 'Share', 'Examples']).map((key, i) => {
                  const Icon = (desktop ? [History, Boxes] : browserCompiler ? [History, Link, Boxes] : [History, Cloud, Link, Boxes])[i]
                  return (
                    <button
                      key={key}
                      aria-pressed={tab === key}
                      onClick={() => {
                        setTab(key)
                        share('')
                        notify('')
                      }}
                    >
                      <Icon />
                      {key}
                    </button>
                  )
                })}
              </div>
              {tab === 'Device' ? (
                <>
                  <p>
                    Named snapshots stay on this computer. Select a snapshot to compare it with your current
                    work.
                  </p>
                  <form className="snapshotForm" onSubmit={(event) => {
                    event.preventDefault()
                    void run(async () => {
                      await saveSnapshot(name, project)
                      list(await snapshots())
                      setFilter('')
                      notify('Snapshot saved.')
                    })
                  }}>
                    <input
                      aria-label="Snapshot name"
                      placeholder="Snapshot name"
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <button className="primary">Save snapshot</button>
                  </form>
                  {local.length > 0 && (
                    <>
                      <div className="snapshotHeading">
                        <b>History ({matches.length})</b>
                        <input type="search" aria-label="Find a snapshot" placeholder="Find a snapshot"
                          value={filter} onChange={(e) => setFilter(e.target.value)} />
                      </div>
                      <div className="vaultList snapshots" key={query}>
                        {matches.map((s) => (
                          <button key={s.id} onClick={() => {
                            notify('')
                            try {
                              show({ next: readProject(s.body) })
                            } catch {
                              notify('This snapshot could not be read. Your open project is unchanged.')
                            }
                          }}>
                            <span>{s.title}</span>
                            <small>{new Date(s.time).toLocaleString()}</small>
                          </button>
                        ))}
                        {!matches.length && <p role="status">No snapshots match this name.</p>}
                      </div>
                    </>
                  )}
                </>
              ) : desktop || tab === 'Examples' ? (
                <Examples project={project} run={run} notify={notify} preview={(next) => show({ next })} />
              ) : tab === 'Server' ? (
                <>
                  <p>
                    Server saves are explicit. While editing, this tab checks for updates every five seconds.
                    Each save checks the latest revision and keeps the last 20 versions.
                  </p>
                  <div className="vaultActions">
                    <button className="primary" onClick={() => run(() => save(true))}>
                      Save new project
                    </button>
                    {remote?.edit && (
                      <button disabled={newer} onClick={() => run(() => save(false))}>
                        Update revision {remote.revision}
                      </button>
                    )}
                    {remote && (
                      <button onClick={() => run(() => load({ id: remote.id, token: remote.token }))}>
                        {newer ? 'New revision · Compare' : 'Compare latest'}
                      </button>
                    )}
                    {remote?.owner && (
                      <button
                        onClick={() =>
                          run(async () =>
                            revisions(
                              (await request('history', { id: remote.id })).items.map((v) => v.revision),
                            ),
                          )
                        }
                      >
                        Version history
                      </button>
                    )}
                  </div>
                  <div className="vaultList">
                    {remote?.owner &&
                      versions.map((revision) => (
                        <button
                          key={revision}
                          onClick={() =>
                            run(async () =>
                              show({
                                remote,
                                next: readProject(
                                  (await request('version', { id: remote.id, revision })).body!,
                                ),
                              }),
                            )
                          }
                        >
                          Compare revision {revision}
                        </button>
                      ))}
                    {items.map((item) => (
                      <button key={item.id} onClick={() => run(() => load({ id: item.id }))}>
                        {item.title}
                        <small>Revision {item.revision}</small>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p>
                    A snapshot link contains your project and code. Recipients open an independent copy.
                    Localhost links need the same Simtronix server.
                  </p>
                  <button
                    onClick={() =>
                      run(async () => share(location.origin + location.pathname + (await portable(project))))
                    }
                  >
                    Create snapshot link
                  </button>
                  {remote?.owner && (
                    <>
                      <p>Server links follow the latest saved revision. Revocation disconnects both links.</p>
                      <div className="vaultActions">
                        <button onClick={() => run(() => invite(false))}>Read-only link</button>
                        <button onClick={() => run(() => invite(true))}>Invite editors</button>
                        <button
                          onClick={() =>
                            run(async () => {
                              await request('revoke', { id: remote.id })
                              share('')
                              notify('Links revoked.')
                            })
                          }
                        >
                          Revoke links
                        </button>
                      </div>
                    </>
                  )}
                  {link && (
                    <div className="vaultActions">
                      <input
                        readOnly
                        aria-label="Share link"
                        value={link}
                        onClick={(e) => e.currentTarget.select()}
                      />
                      <button
                        onClick={() =>
                          run(async () => {
                            await navigator.clipboard.writeText(link)
                            notify('Link copied.')
                          })
                        }
                      >
                        <Copy />
                        Copy
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {note && <p role="status">{note}</p>}
        </fieldset>
      </section>
    </dialog>
  )
}
