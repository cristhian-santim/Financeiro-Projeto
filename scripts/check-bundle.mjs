#!/usr/bin/env node
// Confere o JS de primeira carga das telas depois de `next build`:
//  1. o total gzip de cada rota vigiada não passa do limite (200 kB em /lancamentos, limite ajustável);
//  2. Chart.js e SheetJS (xlsx) não vêm no primeiro carregamento: só por `import()`, quando o gráfico aparece
//     ou quando se clica em "Baixar Excel".
// Uso: node scripts/check-bundle.mjs [--dir .next] [--limit-kb 200] [--route /lancamentos]...
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

export const DEFAULT_LIMIT_KB = 200
export const DEFAULT_ROUTES = ['/lancamentos']
/** Trechos que só existem dentro de cada biblioteca (sobrevivem à minificação). */
export const LIBRARIES = { 'Chart.js': 'DoughnutController', 'SheetJS (xlsx)': 'SheetJS' }

/**
 * @param {{ root: string, buildDir?: string, limitKb?: number, routes?: string[] }} o
 * `root` é a pasta do projeto (onde fica `.next`). Devolve `{ ok, routes: [{ route, gzipKb, chunks, problems }] }`.
 */
export function checkBundle({ root, buildDir = '.next', limitKb = DEFAULT_LIMIT_KB, routes = DEFAULT_ROUTES }) {
  const statsFile = path.join(root, buildDir, 'diagnostics', 'route-bundle-stats.json')
  if (!fs.existsSync(statsFile)) throw new Error(`Não achei ${statsFile}: rode \`npm run build\` antes.`)
  const stats = JSON.parse(fs.readFileSync(statsFile, 'utf8'))
  const report = routes.map((route) => {
    const entry = stats.find((s) => s.route === route)
    if (!entry) throw new Error(`A rota ${route} não está em route-bundle-stats.json.`)
    let gzip = 0
    const problems = []
    for (const rel of entry.firstLoadChunkPaths) {
      const buf = fs.readFileSync(path.join(root, rel))
      gzip += zlib.gzipSync(buf).length
      const text = buf.toString('utf8')
      for (const [name, marker] of Object.entries(LIBRARIES)) {
        if (text.includes(marker)) problems.push(`${name} está no JS de primeira carga (${rel}): importe por import() dinâmico.`)
      }
    }
    const gzipKb = gzip / 1024
    if (gzipKb > limitKb) problems.push(`JS de primeira carga ${gzipKb.toFixed(1)} kB gzip passa do limite de ${limitKb} kB.`)
    return { route, gzipKb, chunks: entry.firstLoadChunkPaths.length, problems }
  })
  return { ok: report.every((r) => r.problems.length === 0), routes: report }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const val = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  const routes = args.flatMap((a, i) => (a === '--route' ? [args[i + 1]] : []))
  try {
    const r = checkBundle({
      root: process.cwd(),
      buildDir: val('--dir') ?? '.next',
      limitKb: Number(val('--limit-kb') ?? DEFAULT_LIMIT_KB),
      routes: routes.length ? routes : DEFAULT_ROUTES,
    })
    for (const x of r.routes) {
      console.log(`${x.route}: ${x.gzipKb.toFixed(1)} kB gzip em ${x.chunks} arquivos`)
      for (const p of x.problems) console.error(`  FALHA: ${p}`)
    }
    process.exit(r.ok ? 0 : 1)
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e))
    process.exit(2)
  }
}
