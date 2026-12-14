import { afterEach, describe, expect, test } from 'vitest'
import { build } from 'esbuild'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
// @ts-expect-error script .mjs sem tipos
import { checkBundle } from '../../scripts/check-bundle.mjs'

describe('check-bundle', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  /** Monta uma pasta `.next` mínima com um chunk de primeira carga e o route-bundle-stats.json que o aponta. */
  async function fakeBuild(entrySource: string, opts: { bytes?: number } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-bundle-'))
    dirs.push(root)
    const rel = '.next/static/chunks/app.js'
    fs.mkdirSync(path.join(root, '.next/static/chunks'), { recursive: true })
    fs.mkdirSync(path.join(root, '.next/diagnostics'), { recursive: true })
    const src = path.join(root, 'entry.ts')
    fs.writeFileSync(src, entrySource)
    const out = await build({ entryPoints: [src], bundle: true, minify: true, write: false, format: 'esm', platform: 'browser', nodePaths: [path.join(process.cwd(), 'node_modules')], logLevel: 'silent', splitting: false })
    let code = out.outputFiles[0].text
    if (opts.bytes) code += `\n/*${zlibNoise(opts.bytes)}*/`
    fs.writeFileSync(path.join(root, rel), code)
    fs.writeFileSync(path.join(root, '.next/diagnostics/route-bundle-stats.json'), JSON.stringify([{ route: '/lancamentos', firstLoadUncompressedJsBytes: code.length, firstLoadChunkPaths: [rel] }]))
    return root
  }
  // bytes pseudoaleatórios (não comprimem), em base64, para passar do limite de gzip
  const zlibNoise = (n: number) => { let s = ''; let x = 12345; while (s.length < n) { x = (x * 1103515245 + 12345) & 0x7fffffff; s += x.toString(36) }; return s.slice(0, n) }

  test('passa quando o JS de primeira carga é pequeno e não traz as bibliotecas', async () => {
    const root = await fakeBuild("console.log('oi')")
    const r = checkBundle({ root })
    expect(r.ok).toBe(true)
    expect(r.routes[0].problems).toEqual([])
  })
  test('falha num build que importa xlsx estaticamente', async () => {
    const root = await fakeBuild("import * as X from 'xlsx'; console.log(X.version)")
    const r = checkBundle({ root })
    expect(r.ok).toBe(false)
    expect(r.routes[0].problems.join('\n')).toMatch(/SheetJS/)
  })
  test('falha num build que importa chart.js estaticamente', async () => {
    const root = await fakeBuild("import Chart from 'chart.js/auto'; console.log(Chart)")
    const r = checkBundle({ root })
    expect(r.ok).toBe(false)
    expect(r.routes[0].problems.join('\n')).toMatch(/Chart\.js/)
  })
  test('falha quando o gzip passa do limite e informa o tamanho', async () => {
    const root = await fakeBuild("console.log('oi')", { bytes: 400_000 })
    expect(zlib.gzipSync(fs.readFileSync(path.join(root, '.next/static/chunks/app.js'))).length).toBeGreaterThan(200 * 1024)
    const r = checkBundle({ root })
    expect(r.ok).toBe(false)
    expect(r.routes[0].problems.join('\n')).toMatch(/passa do limite de 200 kB/)
    expect(checkBundle({ root, limitKb: 1000 }).ok).toBe(true) // o limite é ajustável
  })
  test('sem build, explica o que fazer; rota desconhecida também é erro claro', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'check-bundle-'))
    dirs.push(empty)
    expect(() => checkBundle({ root: empty })).toThrow(/npm run build/)
    const root = await fakeBuild("console.log(1)")
    expect(() => checkBundle({ root, routes: ['/nao-existe'] })).toThrow(/não está/)
  })
})
