// Read only the public component URL identifiers. No artwork, projects or page content.
import { readFile, writeFile } from 'node:fs/promises'
const xml = await readFile(process.argv[2], 'utf8')
if (!xml.trimEnd().endsWith('</urlset>')) throw Error('Incomplete sitemap')
const records = new Map()
const prefix = 'https://docs.cirkitdesigner.com/component/'
for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  if (!url.startsWith(prefix)) continue
  const path = url.slice(prefix.length)
  if (!/^[a-z0-9]{8}-(?:[a-z0-9]{4}-){3}[a-z0-9]{12}(?:\/[a-z0-9-]{1,160})?$/.test(path))
    throw Error('Unexpected component URL format')
  const id = path.slice(0, 36)
  if (records.has(id)) throw Error('Duplicate component ID')
  records.set(id, path)
}
if (records.size < 14131) throw Error('Catalog shrank. Check the source before updating.')
await writeFile(
  new URL('../src/component-paths.txt', import.meta.url),
  [...records.values()]
    .sort(
      (a, b) =>
        Number(a.length === 36) - Number(b.length === 36) ||
        a.slice(37).localeCompare(b.slice(37), 'en') ||
        a.localeCompare(b, 'en'),
    )
    .join('\n') + '\n',
)
