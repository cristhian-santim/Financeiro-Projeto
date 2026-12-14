import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { GET as listRoute } from '@/app/api/v1/transactions/route'
import { GET as backupRoute } from '@/app/api/v1/export/backup/route'
import { GET as xlsxRoute } from '@/app/api/v1/export/xlsx/route'
import { createToken } from '@/server/auth'
import { createTestDb, setDbForTests, type Db } from '@/server/db'
import { listQuery, listTransactions } from '@/server/repo/transactions'
import { SQL, summary } from '@/server/repo/summary'
import { seedLarge } from '../../scripts/seed-large'
import { call } from '../helpers/api'

const N = 200_000
const TODAY = '2026-12-14'
let db: Db
let token: string

beforeAll(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  db = createTestDb()
  seedLarge(db, N)
  setDbForTests(db)
  token = createToken(db, 'perf')
}, 120_000)

const plan = (sql: string, params: Record<string, unknown> = {}) =>
  (db.$client.prepare(`explain query plan ${sql}`).all(params) as { detail: string }[]).map((r) => r.detail)
/** Toda linha do plano que toca `transactions` precisa usar um índice (SEARCH, ou SCAN … USING INDEX), nunca varredura da tabela. */
const usesIndex = (rows: string[]) => {
  const tx = rows.filter((r) => /transactions/.test(r))
  expect(tx.length).toBeGreaterThan(0)
  for (const r of tx) expect(r, rows.join(' | ')).toMatch(/USING (COVERING )?INDEX|USING INTEGER PRIMARY KEY/)
}

describe(`consultas com ${N.toLocaleString('pt-BR')} lançamentos`, () => {
  const base = { limit: 50, today: TODAY }
  test.each([
    ['sem filtro (as últimas)', {}],
    ['por período', { from: '2025-03-01', to: '2025-03-31' }],
    ['por categoria', { category: 'Alimentação' }],
    ['por status (atrasados)', { status: 'late' }],
    ['por tipo e período', { type: 'D', from: '2026-01-01' }],
    ['com cursor', { cursor: Buffer.from('2024-06-15|1000').toString('base64url') }],
  ])('listagem %s usa índice', (_n, f) => {
    const { sql, params } = listQuery({ ...base, ...f })
    usesIndex(plan(sql, params))
  })

  test('resumo: cada leitura de lançamentos usa índice', () => {
    usesIndex(plan(SQL.range, { from: '2025-01-01', to: '2025-12-31' }))
    usesIndex(plan(SQL.nets, { before: '2025-01-01' }))
    usesIndex(plan(SQL.first))
  })

  test('GET /transactions?limit=50 devolve no máximo 50 linhas, e limit enorme é limitado a 500', async () => {
    const r = await (await listRoute(call('GET', '/api/v1/transactions?limit=50', token))).json()
    expect(r.items).toHaveLength(50)
    expect(r.nextCursor).toBeTruthy()
    const big = await (await listRoute(call('GET', '/api/v1/transactions?limit=1000000', token))).json()
    expect(big.items.length).toBeLessThanOrEqual(500)
  })

  test('a primeira página sai rápido (não varre a tabela toda)', () => {
    const q = listQuery({ ...base })
    const s = performance.now()
    db.$client.prepare(q.sql).all(q.params)
    expect(performance.now() - s).toBeLessThan(250)
  })

  test('resumo do ano com 200 mil lançamentos bate com a soma direta no SQL', () => {
    const r = summary(db, { year: 2025, net: false })
    const direct = db.$client
      .prepare(`select t, sum(v) s from transactions where d >= '2025-01-01' and d <= '2025-12-31' and (h is null or h = 0) and (ps is null or ps <> 'cancel') group by t`)
      .all() as { t: string; s: number }[]
    for (const k of ['D', 'R'] as const) expect(r.totals[k]).toBe(direct.find((x) => x.t === k)?.s ?? 0)
    // saldo de abertura calculado = líquido dos anos anteriores, direto no SQL
    const prior = db.$client
      .prepare(`select t, sum(v) s from transactions where d < '2025-01-01' and (h is null or h = 0) and (ps is null or ps <> 'cancel') group by t`)
      .all() as { t: string; s: number }[]
    const net = (prior.find((x) => x.t === 'R')?.s ?? 0) - (prior.find((x) => x.t === 'D')?.s ?? 0)
    expect(r.opening.calculated).toBe(net)
  })
})

describe('conexão', () => {
  test('getDb() 1.000 vezes, mesmo recarregando o módulo como o modo dev, abre um único handle', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-handle-'))
    process.env.FINANCEIRO_DATA_DIR = dir
    const g = globalThis as { __financeiroDb?: Db }
    const saved = g.__financeiroDb
    g.__financeiroDb = undefined // como um processo recém-iniciado
    // cada conexão nova passa uma vez por `pragma('journal_mode = WAL')`: contar isso conta os handles abertos
    const pragma = vi.spyOn(Database.prototype, 'pragma')
    try {
      let first: unknown
      for (let i = 0; i < 1000; i++) {
        if (i % 100 === 0) vi.resetModules() // recarga de módulo (HMR)
        const { getDb } = await import('@/server/db')
        const db1 = getDb()
        first ??= db1
        expect(db1).toBe(first)
      }
      expect(pragma.mock.calls.filter(([x]) => x === 'journal_mode = WAL')).toHaveLength(1)
    } finally {
      pragma.mockRestore()
      ;(g.__financeiroDb as Db | undefined)?.$client.close()
      g.__financeiroDb = saved
      vi.resetModules()
      delete process.env.FINANCEIRO_DATA_DIR
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('o mesmo SQL é preparado uma vez só e reaproveitado', () => {
    const small = createTestDb()
    const spy = vi.spyOn(small.$client, 'prepare')
    for (const d of ['2025-01-01', '2025-02-01', '2025-03-01']) listTransactions(small, { limit: 50, today: TODAY, from: d })
    expect(spy.mock.calls.filter(([s]) => String(s).startsWith('select rowid'))).toHaveLength(1)
    spy.mockRestore()
  })
})

describe('exportações em fluxo (200 mil lançamentos)', () => {
  /** Lê o corpo aos pedaços, medindo o pico do heap do JS; guarda só o começo e o fim. */
  async function drain(res: Response) {
    const reader = res.body!.getReader()
    let peak = 0, bytes = 0, chunks = 0
    let head = Buffer.alloc(0), tail = Buffer.alloc(0)
    let ids = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks++
      bytes += value.length
      if (head.length < 64) head = Buffer.concat([head, Buffer.from(value)]).subarray(0, 64)
      tail = Buffer.concat([tail, Buffer.from(value)]).subarray(-512)
      if (res.headers.get('content-type')?.includes('json')) ids += Buffer.from(value).toString('latin1').split('"id":"').length - 1
      if (chunks % 5 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed)
    }
    return { peak: Math.max(peak, process.memoryUsage().heapUsed), bytes, chunks, head, tail, ids }
  }
  const MB = 1024 * 1024

  test('backup JSON em fluxo: vários pedaços, todos os lançamentos, pico de heap abaixo de 150 MB', async () => {
    const r = await backupRoute(call('GET', '/api/v1/export/backup', token))
    expect(r.status).toBe(200)
    const d = await drain(r)
    expect(d.chunks).toBeGreaterThan(20)
    expect(d.head.toString()).toMatch(/^\{/)
    expect(d.tail.toString().trim()).toMatch(/\}$/)
    expect(d.ids).toBe(N)
    expect(d.peak / MB, `pico ${Math.round(d.peak / MB)} MB`).toBeLessThan(150)
  }, 120_000)

  test('Excel em fluxo: .xlsx válido (zip), pico de heap abaixo de 150 MB', async () => {
    const r = await xlsxRoute(call('GET', '/api/v1/export/xlsx', token))
    expect(r.status).toBe(200)
    const d = await drain(r)
    expect(d.chunks).toBeGreaterThan(20)
    expect(d.head.subarray(0, 2).toString()).toBe('PK')
    const eocd = d.tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    expect(eocd).toBeGreaterThanOrEqual(0)
    expect(d.tail.readUInt16LE(eocd + 10)).toBeGreaterThanOrEqual(6) // [Content_Types], rels, workbook, estilos e abas
    expect(d.peak / MB, `pico ${Math.round(d.peak / MB)} MB`).toBeLessThan(150)
  }, 180_000)
})

afterAll(() => {
  db?.$client.close()
})
