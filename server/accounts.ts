import { queries, type Database } from './database.ts'
import { parseProfile } from '../src/profile.ts'

type Identity = { id: string; name: string; email: string; emailVerified: boolean }
export async function accounts(database: Database, allow = '') {
  const db = queries(database)
  const admins = new Set(
    allow
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  const isAdmin = (user: { email?: unknown; emailVerified?: unknown }) =>
    (user.emailVerified === true || user.emailVerified === 1) &&
    typeof user.email === 'string' &&
    admins.has(user.email.toLowerCase())
  await db.exec(`CREATE TABLE IF NOT EXISTS benchProfiles (
    owner TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE, body TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS benchSessionOwner ON "session"("userId");`)
  async function status(user: Identity) {
    const row = await db.get('SELECT body FROM benchProfiles WHERE owner=?', user.id)
    return {
      name: user.name,
      email: user.email,
      admin: isAdmin(user),
      profile: row ? parseProfile(JSON.parse(String(row.body))) : null,
    }
  }
  const fail = (status: number, error: string) => ({ status, data: { error } })
  async function execute(user: Identity | undefined, route: string, input: Record<string, unknown>) {
    if (!user) return fail(401, 'Sign in to continue.')
    if (route === 'profile') {
      if (input.email !== user.email) return fail(409, 'Your account changed. Reload the page.')
      if (input.op === 'remove') await db.run('DELETE FROM benchProfiles WHERE owner=?', user.id)
      else if (input.op === 'save') {
        const body = JSON.stringify(parseProfile(input.profile))
        await db.run(
          'INSERT INTO benchProfiles(owner,body) VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET body=excluded.body',
          user.id,
          body,
        )
      } else return fail(400, 'Unknown profile operation.')
      return { status: 200, data: await status(user) }
    }
    if (route !== 'admin' || !isAdmin(user)) return fail(403, 'Administrator access required.')
    if (input.op === 'revoke' && typeof input.id === 'string') {
      const target = await db.get('SELECT id,email,"emailVerified" FROM "user" WHERE id=?', input.id)
      if (!target || input.id === user.id || isAdmin(target))
        return fail(403, 'Cannot revoke these sessions.')
      const result = await db.run('DELETE FROM "session" WHERE "userId"=?', input.id)
      return { status: 200, data: { revoked: result } }
    }
    if (input.op !== 'overview') return fail(400, 'Unknown administration operation.')
    const page = Number(input.page ?? 0)
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return fail(400, 'Invalid page.')
    const query = String(input.query ?? '')
      .trim()
      .slice(0, 100)
    const counts = await db.get(
      `SELECT (SELECT COUNT(*) FROM "user") AS users,
      (SELECT COUNT(*) FROM benchProjects) AS projects, (SELECT COUNT(*) FROM benchPackages) AS examples,
      (SELECT COUNT(*) FROM "session" WHERE "expiresAt" > ?) AS sessions`,
      new Date().toISOString(),
    )
    const rows = await db.all(
      `SELECT u.id,u.name,u.email,u."emailVerified",
      (SELECT COUNT(*) FROM benchProjects WHERE owner=u.id) AS projects,
      (SELECT COUNT(*) FROM "session" WHERE "userId"=u.id AND "expiresAt" > ?) AS sessions
      FROM "user" u WHERE ${db.contains}(lower(u.email),lower(?)) > 0 OR ${db.contains}(lower(u.name),lower(?)) > 0
      ORDER BY u."createdAt" DESC, u.id LIMIT 21 OFFSET ?`,
      new Date().toISOString(),
      query,
      query,
      page * 20,
    )
    return {
      status: 200,
      data: {
        counts: Object.fromEntries(Object.entries(counts!).map(([key, value]) => [key, Number(value)])),
        more: rows.length > 20,
        users: rows.slice(0, 20).map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          projects: Number(row.projects),
          sessions: Number(row.sessions),
          admin: isAdmin(row),
        })),
      },
    }
  }
  return { status, execute }
}
