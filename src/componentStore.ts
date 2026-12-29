import { componentName, verifyComponent, type Component } from './components.ts'
const key = 'simtronix.components.v1'
type Store = Pick<Storage, 'getItem' | 'setItem'>
export function installed(store?: Store): Component[] {
  try {
    const rows = JSON.parse((store ?? localStorage).getItem(key) ?? '[]')
    if (!Array.isArray(rows) || rows.length > 64) return []
    const ids = new Set<string>()
    return rows.filter((c) => verifyComponent(c) && !ids.has(componentName(c)) && ids.add(componentName(c)))
  } catch {
    return []
  }
}
export function changeInstall(c: Component, add: boolean, store?: Store) {
  if (!verifyComponent(c)) throw Error('Invalid manifest or incorrect logic outputs.')
  const rows = installed(store)
  const next = rows.filter((item) => componentName(item) !== componentName(c))
  if (add) {
    if (next.length !== rows.length) throw Error('Remove the installed version first.')
    if (next.length >= 64) throw Error('Remove a component before installing another.')
    next.push(c)
  }
  ;(store ?? localStorage).setItem(key, JSON.stringify(next))
  return next
}
