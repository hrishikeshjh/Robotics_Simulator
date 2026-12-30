// Use the SQLite online backup API so committed WAL pages are included.
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
const output = process.argv[2]
if (!output) throw Error('Specify a private backup directory outside the release.')
process.umask(0o077)
const source = join(
  process.env.XDG_DATA_HOME || join(homedir(), '.local/share'),
  'flux-simulator',
  'auth',
  'accounts.sqlite',
)
await mkdir(output, { recursive: true, mode: 0o700 })
const target = resolve(output, new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID() + '.sqlite')
const db = new DatabaseSync(source, { readOnly: true })
try {
  await backup(db, target)
  const copy = new DatabaseSync(target, { readOnly: true })
  try {
    if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      throw Error('Backup verification failed.')
  } finally {
    copy.close()
  }
  console.log(target)
} catch (err) {
  await rm(target, { force: true })
  throw err
} finally {
  db.close()
}
