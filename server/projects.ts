import { packageInfo } from '../src/packages.ts'
import { queries, type Database } from './database.ts'
import { randomBytes } from 'node:crypto'
import { readProject, encodeProject } from '../src/project.ts'

type Item = {
  id: string
  owner: string
  title: string
  body: string
  revision: number
  viewer: string | null
  editor: string | null
}
const key = () => randomBytes(24).toString('base64url')
export async function projectStore(database: Database) {
  const db = queries(database)
  await db.exec(`CREATE TABLE IF NOT EXISTS benchProjects(
   id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,
   revision INTEGER NOT NULL,viewer TEXT UNIQUE,editor TEXT UNIQUE,modified BIGINT NOT NULL);
   CREATE INDEX IF NOT EXISTS benchOwner ON benchProjects(owner,modified);
   CREATE TABLE IF NOT EXISTS benchPackages(
     id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,author TEXT NOT NULL,
     license TEXT NOT NULL,version TEXT NOT NULL,target TEXT NOT NULL,part TEXT NOT NULL,
     body TEXT NOT NULL,created BIGINT NOT NULL,UNIQUE(owner,title,part,target,version));
   CREATE TABLE IF NOT EXISTS benchRevisions(
     id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(id,revision));`)
  return async function execute(user: string | null, input: Record<string, unknown>) {
    const { op, id, token, revision } = input
    function fail(error: string, status = 400) {
      return { status, data: { error } }
    }
    const ok = (data: object) => ({ status: 200, data })
    if (op === 'packages') {
      return ok({
        items: await db.all(
          'SELECT id,title,author,license,version,target,part,CASE WHEN owner=? THEN 1 ELSE 0 END AS mine FROM benchPackages ORDER BY mine DESC,created DESC LIMIT 200',
          user,
        ),
      })
    }
    if (op === 'example' && typeof id === 'string') {
      const example = await db.get('SELECT body FROM benchPackages WHERE id=?', id)
      return example ? ok(example) : fail('This example is no longer available.', 404)
    }
    if (!user && op !== 'open') return fail('Sign in to save or edit server projects.', 401)
    if (op === 'list') {
      const items = await db.all(
        'SELECT id,title,revision,modified FROM benchProjects WHERE owner=? ORDER BY modified DESC LIMIT 100',
        user,
      )
      return ok({ items: items.map((row) => ({ ...row, modified: Number(row.modified) })) })
    }
    function project() {
      if (typeof input.body !== 'string' || input.body.length > 512000) throw Error()
      const p = readProject(input.body)
      return { title: p.name.slice(0, 100), body: encodeProject(p) }
    }
    if (op === 'publish') {
      const { body } = project()
      const info = packageInfo(readProject(body), input)
      if (Number((await db.get('SELECT count(*) AS n FROM benchPackages WHERE owner=?', user))?.n) >= 40)
        return fail('Withdraw an older example first.', 409)
      const newId = key()
      const result = await db.run(
        'INSERT INTO benchPackages VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
        newId,
        user,
        info.title,
        info.author,
        info.license,
        info.version,
        info.target,
        info.part,
        body,
        Date.now(),
      )
      return result ? ok({ id: newId }) : fail('That version is already shared. Pick a new version.', 409)
    }
    if (op === 'withdraw' && typeof id === 'string') {
      const result = await db.run('DELETE FROM benchPackages WHERE id=? AND owner=?', id, user)
      return result ? ok({ removed: true }) : fail('Example unavailable.', 404)
    }
    if (op === 'create') {
      const item = project()
      const newId = key()
      if (Number((await db.get('SELECT count(*) AS n FROM benchProjects WHERE owner=?', user))?.n) >= 100)
        return fail('Project limit reached.', 409)
      await db.run(
        'INSERT INTO benchProjects VALUES(?,?,?,?,1,NULL,NULL,?)',
        newId,
        user,
        item.title,
        item.body,
        Date.now(),
      )
      return ok({ id: newId, revision: 1 })
    }
    const byLink = typeof token === 'string' && token.length === 32
    const row = byLink
      ? await db.get<Item>('SELECT * FROM benchProjects WHERE viewer=? OR editor=?', token, token)
      : user && typeof id === 'string'
        ? await db.get<Item>('SELECT * FROM benchProjects WHERE id=? AND owner=?', id, user)
        : undefined
    if (!row) return fail('This project is unavailable or its link has expired.', 404)
    const owner = !!user && row.owner === user && !byLink
    const edit = owner || !!(user && byLink && token === row.editor)
    if (op === 'revision' && edit) return ok({ revision: row.revision })
    if (op === 'open') {
      return ok({
        id: row.id,
        revision: row.revision,
        edit,
        owner,
        body: revision === row.revision ? undefined : row.body,
      })
    }
    if (op === 'save' && edit) {
      if (row.revision !== revision) return fail('A newer revision exists. Compare it before saving.', 409)
      const item = project()
      const changed = await db.conditionalWrite(
        [
          'UPDATE benchProjects SET title=?,body=?,revision=revision+1,modified=? WHERE id=? AND revision=? AND (owner=? OR editor=?)',
          item.title,
          item.body,
          Date.now(),
          row.id,
          row.revision,
          owner ? user : null,
          byLink ? token : null,
        ],
        ['INSERT INTO benchRevisions VALUES(?,?,?)', row.id, row.revision, row.body],
        ['DELETE FROM benchRevisions WHERE id=? AND revision<=?', row.id, row.revision - 20],
      )
      return changed
        ? ok({ id: row.id, revision: row.revision + 1 })
        : fail('Project changed. Refresh and compare.', 409)
    }
    if (!owner) return fail('Owner access required.', 403)
    if (op === 'history') {
      return ok({
        items: await db.all('SELECT revision FROM benchRevisions WHERE id=? ORDER BY revision DESC', row.id),
      })
    }
    if (op === 'version' && typeof revision === 'number') {
      const record = await db.get(
        'SELECT body FROM benchRevisions WHERE id=? AND revision=?',
        row.id,
        revision,
      )
      return record ? ok(record) : fail('Revision unavailable.', 404)
    }
    if (op === 'revoke') {
      await db.run('UPDATE benchProjects SET viewer=NULL,editor=NULL WHERE id=?', row.id)
      return ok({ revoked: true })
    }
    if (op === 'invite') {
      const column = input.edit === true ? 'editor' : 'viewer'
      const invite = await db.get(
        `UPDATE benchProjects SET ${column}=COALESCE(${column},?) WHERE id=? RETURNING ${column} AS token`,
        key(),
        row.id,
      )
      return ok({ token: invite!.token })
    }
    return fail('Unknown project operation.')
  }
}
