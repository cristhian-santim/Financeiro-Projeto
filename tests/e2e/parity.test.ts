// Paridade ponta a ponta com o app antigo, sobre o SEU backup real. Rode com `npm run test:parity`.
//
//   FINANCEIRO_REAL_BACKUP=<backup.json>   (obrigatório) backup JSON atual do app antigo, fora do repositório
//   FINANCEIRO_LEGACY_HTML=<arquivo.html>  o app antigo (padrão: <pasta de dados>/Meu-Financeiro.legacy.html)
//   FINANCEIRO_GOLDEN=<golden.json>        golden já gerado para esse mesmo backup (pula a geração)
//
// O golden vem do próprio app antigo (tools/legacy-golden/generate.mjs), com a data congelada em 2026-12-14.
// Qualquer diferença, de 1 centavo que seja, falha o teste.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { GET as summary } from '@/app/api/v1/summary/route'
import { GET as loan } from '@/app/api/v1/loan/route'
import { GET as occurrences } from '@/app/api/v1/agenda/occurrences/route'
import { GET as receivables } from '@/app/api/v1/receivables/route'
import { holidays } from '@/domain/dates'
import { createToken } from '@/server/auth'
import { createTestDb, setDbForTests, type Db } from '@/server/db'
import { importState } from '@/server/import/importState'
import { call } from '../helpers/api'
import type { Golden } from '../helpers/golden'

const BACKUP = process.env.FINANCEIRO_REAL_BACKUP
const dataDir = process.env.FINANCEIRO_DATA_DIR ?? path.join(os.homedir(), 'Documents', 'meu-financeiro-dados')

/** Mostra as primeiras diferenças com a chave, e o total, em vez de parar na primeira. */
function expectNoDiffs(what: string, diffs: string[]) {
  const shown = diffs.slice(0, 25).join('\n')
  expect(diffs, `${what}: ${diffs.length} diferença(s)\n${shown}${diffs.length > 25 ? `\n… e mais ${diffs.length - 25}` : ''}`).toEqual([])
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const diff = (diffs: string[], key: string, got: unknown, want: unknown) => {
  if (!same(got, want)) diffs.push(`${key}: novo=${JSON.stringify(got)} antigo=${JSON.stringify(want)}`)
}

if (!BACKUP) {
  test('FINANCEIRO_REAL_BACKUP definido', () => {
    throw new Error(
      'A paridade precisa do seu backup real e não pula em silêncio.\n' +
        'Baixe o backup atual no app antigo (Dados → Baixar backup), guarde FORA do repositório e rode:\n' +
        '  FINANCEIRO_REAL_BACKUP=~/Documents/meu-financeiro-dados/backup-atual.json npm run test:parity',
    )
  })
} else {
  describe('paridade com o app antigo (backup real)', () => {
    let g: Golden
    let db: Db
    let token: string
    const get = async (fn: (r: Request) => Promise<Response> | Response, url: string) => {
      const r = await fn(call('GET', url, token))
      if (r.status !== 200) throw new Error(`${url} respondeu ${r.status}: ${await r.text()}`)
      return (await r.json()) as any
    }

    beforeAll(() => {
      const backup = path.resolve(BACKUP.replace(/^~(?=$|\/)/, os.homedir()))
      if (!fs.existsSync(backup)) throw new Error(`FINANCEIRO_REAL_BACKUP não existe: ${backup}`)
      let goldenFile = process.env.FINANCEIRO_GOLDEN
      if (!goldenFile) {
        const html = process.env.FINANCEIRO_LEGACY_HTML ?? path.join(dataDir, 'Meu-Financeiro.legacy.html')
        if (!fs.existsSync(html)) throw new Error(`HTML do app antigo não encontrado: ${html} (defina FINANCEIRO_LEGACY_HTML ou FINANCEIRO_GOLDEN)`)
        goldenFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'parity-')), 'golden.json')
        execFileSync('node', ['tools/legacy-golden/generate.mjs', html, backup, goldenFile], { stdio: 'pipe' })
      }
      g = JSON.parse(fs.readFileSync(goldenFile, 'utf8')) as Golden
      process.env.FINANCEIRO_TODAY = g.today
      db = createTestDb()
      setDbForTests(db)
      importState(db, JSON.parse(fs.readFileSync(backup, 'utf8')))
      token = createToken(db, 'paridade')
    }, 120_000)

    test('feriados de 2024 a 2030', () => {
      const diffs: string[] = []
      for (const [y, list] of Object.entries(g.holidays)) diff(diffs, y, holidays(+y).map((h) => ({ d: h.d, n: h.n, f: h.f })), list)
      expectNoDiffs('feriados', diffs)
    })

    test('/summary: totais e por categoria, bruto e líquido, ano e cada mês', async () => {
      const diffs: string[] = []
      let n = 0
      for (const [net, T, B] of [[0, g.totals, g.byCategory], [1, g.totalsNet, g.byCategoryNet]] as const) {
        for (const k of Object.keys(T)) {
          const qs = k.length === 4 ? `?year=${k}&net=${net}` : `?year=${k.slice(0, 4)}&month=${+k.slice(5)}&net=${net}`
          const r = await get(summary, `/api/v1/summary${qs}`)
          const cats: Record<string, number> = {}
          for (const t of ['D', 'R']) for (const [name, v] of r.byCategory[t]) cats[`${t}|${name}`] = v
          diff(diffs, `totais ${net ? 'líquido ' : ''}${k}`, r.totals, T[k])
          diff(diffs, `categorias ${net ? 'líquido ' : ''}${k}`, cats, B[k])
          n++
        }
      }
      expect(n).toBeGreaterThan(0)
      expectNoDiffs('/summary', diffs)
    })

    test('/summary: saldo atual e previsto de cada ano, e pagos/recebidos de cada mês (payStat)', async () => {
      const diffs: string[] = []
      for (const [y, b] of Object.entries(g.balances)) diff(diffs, `saldos ${y}`, (await get(summary, `/api/v1/summary?year=${y}`)).balances, b)
      for (const [ym, p] of Object.entries(g.payStat)) diff(diffs, `payStat ${ym}`, (await get(summary, `/api/v1/summary?year=${ym.slice(0, 4)}&month=${+ym.slice(5)}`)).payStat, p)
      expectNoDiffs('saldos e payStat', diffs)
    })

    test('/loan: principal e saldo em cada data do golden', async () => {
      const diffs: string[] = []
      const dates = Object.keys(g.loan)
      for (const d of dates) {
        const r = await get(loan, `/api/v1/loan?ref=${d}`)
        diff(diffs, `empréstimo ${d}`, { principal: r.principal, balance: r.balance }, g.loan[d])
      }
      expectNoDiffs(`/loan (${dates.length} datas)`, diffs)
    })

    test('/agenda/occurrences: chave, valor, data nominal e efetiva, status e fatura de cada ocorrência', async () => {
      const yms = Object.keys(g.occurrences).sort()
      const diffs: string[] = []
      if (yms.length) {
        const r = await get(occurrences, `/api/v1/agenda/occurrences?from=${yms[0]}&to=${yms[yms.length - 1]}`)
        const got: Record<string, unknown[]> = {}
        for (const o of r.items) (got[o.key.split('|')[1]] ??= []).push({ key: o.key, v: o.v, nom: o.nom, ef: o.ef, status: o.status, fat: o.fat })
        for (const ym of yms) diff(diffs, `agenda ${ym}`, got[ym] ?? [], g.occurrences[ym])
      }
      expectNoDiffs('/agenda/occurrences', diffs)
    })

    test('/receivables: previsto e recebido de cada mês', async () => {
      const diffs: string[] = []
      for (const [ym, v] of Object.entries(g.receivables)) {
        const m = (await get(receivables, `/api/v1/receivables?ym=${ym}`)).month
        diff(diffs, `a receber ${ym}`, { planned: m.planned, received: m.received }, v)
      }
      expectNoDiffs('/receivables', diffs)
    })
  })
}
