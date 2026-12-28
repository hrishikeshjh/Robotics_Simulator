export type Remote = {
  id: string
  revision: number
  token?: string
  edit: boolean
  owner: boolean
  base?: string
}
export type Result = Remote & { body?: string; items: { id: string; title: string; revision: number }[] }
export async function request<T = Result>(op: string, params: object = {}): Promise<T> {
  const res = await fetch('/api/auth/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, ...params }),
    cache: 'no-store',
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Server project unavailable.')
  return data
}
