import { encodeProject, readProject, type Project } from './project.ts'
import type { Target } from './hardware.ts'
// Retain the original storage keys so existing workspaces reopen after the Simtronix rename.
const storeKey = 'flux.project.v1'
export const boardKey = (t: Target) => (t === 'uno' ? storeKey : storeKey + '.esp32')
export async function preserveBeforeOpen(current: Project, next: Project) {
  const from = current.circuit.target ?? 'uno'
  const to = next.circuit.target ?? 'uno'
  if (from !== to) {
    const other = localStorage.getItem(boardKey(to))
    if (other) {
      const previous = readProject(other)
      await saveSnapshot('Before switching · ' + previous.name, previous)
    }
  }
  await saveSnapshot('Before opening ' + next.name, current)
}
export type Snapshot = { id: string; title: string; time: number; body: string }
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('simtronix.history', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('versions', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('versions', mode)
      const request = action(tx.objectStore('versions'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error ?? new Error('Snapshot operation failed.'))
    })
  } finally {
    db.close()
  }
}
export const snapshots = async () =>
  ((await transact('readonly', (s) => s.getAll())) as Snapshot[]).sort((a, b) => b.time - a.time)
export async function saveSnapshot(title: string, project: Project) {
  const body = encodeProject(project)
  readProject(body)
  await transact('readwrite', (s) =>
    s.add({ id: crypto.randomUUID(), time: Date.now(), title: title.trim() || project.name, body }),
  )
}
export function compare(before: Project, after: Project) {
  const lines = (s: string) => s.split('\n')
  const edits = (a: string, b: string) => {
    const x = lines(a),
      y = lines(b)
    return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i).filter((i) => x[i] !== y[i])
      .length
  }
  const parts = (p: Project) => [
    ...p.circuit.parts,
    ...(p.circuit.blocks ?? []),
    ...(p.circuit.devices ?? []),
  ]
  const items = new Map(parts(before).map((item) => [item.id, JSON.stringify(item)]))
  let added = 0,
    changed = 0
  for (const item of parts(after)) {
    if (!items.has(item.id)) added++
    else if (items.get(item.id) !== JSON.stringify(item)) changed++
    items.delete(item.id)
  }
  return {
    lines: edits(before.code, after.code) + edits(before.python ?? '', after.python ?? ''),
    added,
    changed,
    removed: items.size,
    course: JSON.stringify(before.circuit.course) !== JSON.stringify(after.circuit.course),
  }
}
export async function portable(project: Project) {
  const stream = new Blob([encodeProject(project)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (bytes.length > 24000) throw Error('Project too large for a link. Export JSON instead.')
  return (
    '#copy=' +
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
  )
}
export async function unpack(hash: string) {
  if (!hash.startsWith('#copy=') || hash.length > 32100) throw Error('Invalid snapshot link.')
  const bytes = Uint8Array.from(atob(hash.slice(6).replaceAll('-', '+').replaceAll('_', '/')), (s) =>
    s.charCodeAt(0),
  )
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  let count = 0,
    text = ''
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    count += value.byteLength
    if (count > 1000000) {
      await reader.cancel()
      throw Error('Snapshot too large.')
    }
    text += decoder.decode(value, { stream: true })
  }
  return readProject(text + decoder.decode())
}
