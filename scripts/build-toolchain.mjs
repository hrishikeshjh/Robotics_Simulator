import { mkdir, readFile, readdir, writeFile, copyFile, stat, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
const root = fileURLToPath(new URL('..', import.meta.url))
const clangPkg = JSON.parse(await readFile(join(root, 'node_modules/@yowasp/clang/package.json'), 'utf8'))
const clangDir = join(root, 'node_modules/@yowasp/clang/gen')
const outDir = join(root, 'dist/toolchain')
const MAX_FILE_BYTES = 25 * 1024 * 1024

await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

// Compress large assets so every file stays below Cloudflare's 25 MiB static asset limit.
const compress = new Set(['llvm.core.wasm', 'llvm-resources.tar'])
for (const name of await readdir(clangDir)) {
  if (!/^(bundle\.js|llvm.*\.(wasm|tar))$/.test(name)) continue
  const src = join(clangDir, name)
  if (compress.has(name)) {
    const raw = await readFile(src)
    const packed = gzipSync(raw, { level: 9 })
    if (packed.length >= MAX_FILE_BYTES)
      throw Error(`${name} compressed to ${packed.length} bytes, exceeding 25 MiB asset limit.`)
    await writeFile(join(outDir, name + '.bin'), packed)
    console.log(`toolchain: ${name}.bin (${(packed.length / 1024 / 1024).toFixed(2)} MiB)`)
  } else {
    await copyFile(src, join(outDir, name))
  }
}

const headers = {}
for (const name of await readdir(join(root, 'simulator/include'))) {
  if (name.endsWith('.h')) headers[name] = await readFile(join(root, 'simulator/include', name), 'utf8')
}
await writeFile(join(outDir, 'headers.json'), JSON.stringify(headers))

// Bundle the worker using esbuild from desktop/node_modules if present, otherwise simple copy.
const workerSrc = (await readFile(join(root, 'scripts/web-compiler.worker.mjs'), 'utf8')).replaceAll(
  '__TOOLCHAIN_VERSION__',
  clangPkg.version,
)
const clangHelper = (await readFile(join(root, 'desktop/clang.mjs'), 'utf8')).replace(
  /^export /gm,
  '',
)
const standalone = workerSrc
  .replace("import { compile } from '../desktop/clang.mjs'\n", clangHelper + '\n')
await writeFile(join(outDir, 'compiler.worker.mjs'), standalone)

// Double-check every file in dist/ fits under Cloudflare's 25 MiB per-file limit.
async function checkDir(dir) {
  for (const name of await readdir(dir)) {
    const full = join(dir, name)
    const info = await stat(full)
    if (info.isDirectory()) await checkDir(full)
    else if (info.size >= MAX_FILE_BYTES)
      throw Error(`${resolve(full)} is ${info.size} bytes (exceeds Cloudflare 25 MiB asset limit).`)
  }
}
await checkDir(join(root, 'dist'))
console.log(`toolchain: ready (${clangPkg.version})`)
