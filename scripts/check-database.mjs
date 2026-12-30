// Initialize the same tables as the server without starting OAuth or printing credentials.
import { openAuth } from '../server/auth.ts'
import { appTables, closeDatabase, openDatabase } from '../server/database.ts'

async function check() {
  const env = process.env
  if (!env.SIMTRONIX_DATABASE_URL || (env.BETTER_AUTH_SECRET?.length ?? 0) < 32)
    throw Error('Configure PostgreSQL and a stable Better Auth secret first.')
  const app = await openAuth(env, new URL(env.BETTER_AUTH_URL || 'http://127.0.0.1:5173').origin, '')
  await app.close()
  const db = openDatabase(env, '')
  try {
    const { rows } = await db.query(
      `SELECT tablename FROM pg_tables WHERE schemaname='simtronix' AND rowsecurity`,
    )
    if (!appTables.every((name) => rows.some((row) => row.tablename === name))) throw Error('Missing tables.')
    console.log('PostgreSQL connected. All eight Simtronix tables are ready in the private schema.')
  } finally {
    await closeDatabase(db)
  }
}

check().catch((error) => {
  const code = String(error.code ?? '')
  console.error(
    'Database check failed. Check server settings, certificate and schema permissions.',
    /^[A-Z0-9_]+$/.test(code) ? code : '',
  )
  process.exitCode = 1
})
