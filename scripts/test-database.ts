// The optional PostgreSQL test target must be a local cluster with CREATEDB.
// Never run simulated OAuth or destructive tests in the configured application database.
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'

export async function testDatabase() {
  const value = process.env.SIMTRONIX_TEST_DATABASE_URL
  if (!value) return { url: undefined, dispose: async () => {} }
  const url = URL.parse(value)
  if (!url || url.hostname !== '127.0.0.1' || url.search || url.hash || url.protocol !== 'postgresql:')
    throw Error('Use a disposable loopback PostgreSQL test cluster.')
  const name = 'sim_test_' + randomUUID().replaceAll('-', '')
  const admin = new Client({ connectionString: value })
  await admin.connect()
  const dispose = async () => {
    try {
      await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`)
    } finally {
      await admin.end()
    }
  }
  try {
    await admin.query(`CREATE DATABASE "${name}"`)
  } catch (error) {
    await admin.end()
    throw error
  }
  url.pathname = '/' + name
  const client = new Client({ connectionString: url.href })
  try {
    await client.connect()
    await client.query('CREATE SCHEMA simtronix')
    return { url: url.href, dispose }
  } catch (error) {
    await dispose()
    throw error
  } finally {
    await client.end()
  }
}
