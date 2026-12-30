import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Pool } from 'pg'

export type Database = DatabaseSync | Pool
type Value = string | number | null
type Statement = [string, ...Value[]]
type Row = Record<string, unknown>

export function openDatabase(env: NodeJS.ProcessEnv, dir: string): Database {
  const connectionString = env.SIMTRONIX_DATABASE_URL
  if (!connectionString) {
    if (env.SIMTRONIX_DATABASE_CA) throw Error('Set SIMTRONIX_DATABASE_URL when specifying a database CA.')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const db = new DatabaseSync(join(dir, 'accounts.sqlite'))
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
    return db
  }
  // URL parameters can override pg's TLS settings. Accept only a plain server URL.
  const url = URL.parse(connectionString)
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.search ||
    url.hash ||
    !url.username ||
    !url.password
  )
    throw Error('Use a PostgreSQL URL with credentials and no query parameters.')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const ca = env.SIMTRONIX_DATABASE_CA
  const pool = new Pool({
    connectionString,
    ssl: local && !ca ? false : { rejectUnauthorized: true, ca: ca ? readFileSync(ca, 'utf8') : undefined },
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    async onConnect(client) {
      await client.query('SET search_path TO simtronix')
      const { rows } = await client.query('SELECT current_schema() AS schema')
      if (rows[0]?.schema !== 'simtronix') throw Error('Private simtronix schema unavailable.')
    },
  })
  pool.on('error', () => console.error('An idle PostgreSQL connection was lost.'))
  return pool
}

export async function closeDatabase(db: Database) {
  if (db instanceof DatabaseSync) db.close()
  else await db.end()
}

// The stores use fixed SQL with positional parameters. Values never enter the SQL text.
function postgres(text: string) {
  let index = 0
  return text.replaceAll('?', () => '$' + ++index)
}

export function queries(db: Database) {
  const sqlite = db instanceof DatabaseSync
  async function all<T = Row>(text: string, ...values: Value[]): Promise<T[]> {
    return (sqlite ? db.prepare(text).all(...values) : (await db.query(postgres(text), values)).rows) as T[]
  }
  return {
    contains: sqlite ? 'instr' : 'strpos',
    async exec(text: string) {
      if (sqlite) db.exec(text)
      else await db.query(text)
    },
    all,
    async get<T = Row>(...statement: Statement): Promise<T | undefined> {
      return (await all<T>(...statement))[0]
    },
    async run(text: string, ...values: Value[]) {
      return sqlite
        ? Number(db.prepare(text).run(...values).changes)
        : ((await db.query(postgres(text), values)).rowCount ?? 0)
    },
    // History changes are conditional on winning the revision check. Never yield
    // inside a SQLite transaction or switch clients inside a PostgreSQL one.
    async conditionalWrite([text, ...values]: Statement, ...following: Statement[]) {
      if (sqlite) {
        db.exec('BEGIN IMMEDIATE')
        try {
          const changed = !!db.prepare(text).run(...values).changes
          if (changed) for (const [sql, ...params] of following) db.prepare(sql).run(...params)
          db.exec('COMMIT')
          return changed
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      }
      const client = await db.connect()
      let discard = false
      try {
        await client.query('BEGIN')
        const changed = !!(await client.query(postgres(text), values)).rowCount
        if (changed) for (const [sql, ...params] of following) await client.query(postgres(sql), params)
        await client.query('COMMIT')
        return changed
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch {
          discard = true
        }
        throw error
      } finally {
        client.release(discard)
      }
    },
  }
}

// Only this server owns the tables. If another role later receives grants,
// PostgreSQL still denies it rows by default. Better Auth authorizes each request.
export const appTables = [
  'user',
  'account',
  'session',
  'verification',
  'benchprofiles',
  'benchprojects',
  'benchrevisions',
  'benchpackages',
]
export async function protectTables(db: Database) {
  if (db instanceof DatabaseSync) return
  const result = await db.query(
    "SELECT tablename, rowsecurity, tableowner=current_user AS owned FROM pg_tables WHERE schemaname='simtronix' AND tablename=ANY($1::text[])",
    [appTables],
  )
  if (result.rows.length !== appTables.length || result.rows.some((row) => !row.owned))
    throw Error('The application role must own its private tables.')
  const changes = appTables.filter((name) =>
    result.rows.some((row) => row.tablename === name && !row.rowsecurity),
  )
  if (changes.length)
    await db.query(
      changes.map((name) => `ALTER TABLE simtronix."${name}" ENABLE ROW LEVEL SECURITY`).join(';'),
    )
}
