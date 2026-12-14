import { test, expect, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-db-'))
process.env.FINANCEIRO_DATA_DIR = tmp
afterAll(async () => {
  const { closeDb } = await import('@/server/db')
  closeDb()
  fs.rmSync(tmp, { recursive: true, force: true })
})

const TABLES = [
  'categories', 'transactions', 'budgets', 'cards', 'devs', 'agenda_items', 'agenda_occurrences',
  'agenda_holidays', 'loan_aportes', 'loan_payments', 'receivables', 'settings', 'log', 'api_tokens',
]

test('createTestDb cria todas as tabelas', async () => {
  const { createTestDb } = await import('@/server/db')
  const names = createTestDb().$client.prepare("select name from sqlite_master where type='table'").all().map((r: any) => r.name)
  for (const t of TABLES) expect(names, t).toContain(t)
})

test('getDb devolve a mesma instância e usa modo WAL', async () => {
  const { getDb } = await import('@/server/db')
  const a = getDb(), b = getDb()
  expect(a).toBe(b)
  expect(a.$client.pragma('journal_mode', { simple: true })).toBe('wal')
  expect(a.$client.pragma('foreign_keys', { simple: true })).toBe(1)
  expect(fs.existsSync(path.join(tmp, 'financeiro.db'))).toBe(true)
})

test('lançamentos têm índices em data, categoria e status', async () => {
  const { createTestDb } = await import('@/server/db')
  const c = createTestDb().$client
  const cols = new Set<string>()
  for (const ix of c.prepare("pragma index_list('transactions')").all() as any[]) {
    for (const col of c.prepare(`pragma index_info('${ix.name}')`).all() as any[]) cols.add(col.name)
  }
  for (const col of ['d', 'c', 'ps']) expect(cols, col).toContain(col)
})
