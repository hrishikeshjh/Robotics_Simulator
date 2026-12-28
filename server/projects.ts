import { packageInfo } from '../src/packages.ts'
import type { DatabaseSync } from 'node:sqlite'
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
export function projectStore(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS benchProjects(
   id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,
   revision INTEGER NOT NULL,viewer TEXT UNIQUE,editor TEXT UNIQUE,modified INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS benchOwner ON benchProjects(owner,modified);
   CREATE TABLE IF NOT EXISTS benchPackages(
     id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,author TEXT NOT NULL,
     license TEXT NOT NULL,version TEXT NOT NULL,target TEXT NOT NULL,part TEXT NOT NULL,
     body TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(owner,title,part,target,version));
   CREATE TABLE IF NOT EXISTS benchRevisions(
     id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(id,revision));`)
  return function execute(user: string | null, input: Record<string, unknown>) {
    const { op, id, token, revision } = input
    function fail(error: string, status = 400) {
      return { status, data: { error } }
    }
    const ok = (data: object) => ({ status: 200, data })
    if (op === 'packages') {
      return ok({
        items: db
          .prepare(
            'SELECT id,title,author,license,version,target,part,CASE WHEN owner=? THEN 1 ELSE 0 END AS mine FROM benchPackages ORDER BY mine DESC,created DESC LIMIT 200',
          )
          .all(user),
      })
    }
    if (op === 'example' && typeof id === 'string') {
      const example = db.prepare('SELECT body FROM benchPackages WHERE id=?').get(id)
      return example ? ok(example) : fail('This example is no longer available.', 404)
    }
    if (!user && op !== 'open') return fail('Sign in to save or edit server projects.', 401)
    if (op === 'list') {
      return ok({
        items: db
          .prepare(
            'SELECT id,title,revision,modified FROM benchProjects WHERE owner=? ORDER BY modified DESC LIMIT 100',
          )
          .all(user),
      })
    }
    function project() {
      if (typeof input.body !== 'string' || input.body.length > 512000) throw Error()
      const p = readProject(input.body)
      return { title: p.name.slice(0, 100), body: encodeProject(p) }
    }
    if (op === 'publish') {
      const { body } = project()
      const info = packageInfo(readProject(body), input)
      if (
        (db.prepare('SELECT count(*) AS n FROM benchPackages WHERE owner=?').get(user) as { n: number }).n >=
        40
      )
        return fail('Withdraw an older example first.', 409)
      const newId = key()
      const result = db
        .prepare('INSERT OR IGNORE INTO benchPackages VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(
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
      return result.changes
        ? ok({ id: newId })
        : fail('That version is already shared. Pick a new version.', 409)
    }
    if (op === 'withdraw' && typeof id === 'string') {
      const result = db.prepare('DELETE FROM benchPackages WHERE id=? AND owner=?').run(id, user)
      return result.changes ? ok({ removed: true }) : fail('Example unavailable.', 404)
    }
    if (op === 'create') {
      const item = project()
      const newId = key()
      if (
        (db.prepare('SELECT count(*) AS n FROM benchProjects WHERE owner=?').get(user) as { n: number }).n >=
        100
      )
        return fail('Project limit reached.', 409)
      db.prepare('INSERT INTO benchProjects VALUES(?,?,?,?,1,NULL,NULL,?)').run(
        newId,
        user,
        item.title,
        item.body,
        Date.now(),
      )
      return ok({ id: newId, revision: 1 })
    }
    const byLink = typeof token === 'string' && token.length === 32
    const row = (
      byLink
        ? db.prepare('SELECT * FROM benchProjects WHERE viewer=? OR editor=?').get(token, token)
        : user && typeof id === 'string'
          ? db.prepare('SELECT * FROM benchProjects WHERE id=? AND owner=?').get(id, user)
          : undefined
    ) as Item | undefined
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
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = db
          .prepare(
            'UPDATE benchProjects SET title=?,body=?,revision=revision+1,modified=? WHERE id=? AND revision=?',
          )
          .run(item.title, item.body, Date.now(), row.id, row.revision)
        if (!result.changes) {
          db.exec('ROLLBACK')
          return fail('Project changed. Refresh and compare.', 409)
        }
        db.prepare('INSERT INTO benchRevisions VALUES(?,?,?)').run(row.id, row.revision, row.body)
        db.prepare('DELETE FROM benchRevisions WHERE id=? AND revision<=?').run(row.id, row.revision - 20)
        db.exec('COMMIT')
        return ok({ id: row.id, revision: row.revision + 1 })
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    if (!owner) return fail('Owner access required.', 403)
    if (op === 'history') {
      return ok({
        items: db
          .prepare('SELECT revision FROM benchRevisions WHERE id=? ORDER BY revision DESC')
          .all(row.id),
      })
    }
    if (op === 'version' && typeof revision === 'number') {
      const record = db
        .prepare('SELECT body FROM benchRevisions WHERE id=? AND revision=?')
        .get(row.id, revision)
      return record ? ok(record) : fail('Revision unavailable.', 404)
    }
    if (op === 'revoke') {
      db.prepare('UPDATE benchProjects SET viewer=NULL,editor=NULL WHERE id=?').run(row.id)
      return ok({ revoked: true })
    }
    if (op === 'invite') {
      const column = input.edit === true ? 'editor' : 'viewer'
      const token = row[column] ?? key()
      db.prepare('UPDATE benchProjects SET ' + column + '=? WHERE id=?').run(token, row.id)
      return ok({ token })
    }
    return fail('Unknown project operation.')
  }
}
