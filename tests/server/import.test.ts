import { describe, test, expect } from 'vitest'
import fs from 'node:fs'
import { createTestDb } from '@/server/db'
import { importState, legacyMigrationsMissing } from '@/server/import/importState'
import { exportLegacy } from '@/server/import/exportLegacy'
import { fromLegacyState } from '@/domain/legacy'
import { transactions } from '@/server/db/schema'
import { loadGolden } from '../helpers/golden'

const original = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8'))

test('importar o fixture e exportar de volta devolve o mesmo estado', () => {
  const db = createTestDb()
  importState(db, original)
  expect(exportLegacy(db)).toEqual(original)
})

test('round-trip em centavos para o estado do golden (sintético ou real)', () => {
  const { g } = loadGolden()
  const db = createTestDb()
  importState(db, g.state)
  expect(fromLegacyState(exportLegacy(db))).toEqual(fromLegacyState(g.state))
})

test('importar duas vezes dá o mesmo banco', () => {
  const db = createTestDb()
  const r1 = importState(db, original)
  const r2 = importState(db, original)
  expect(r2).toEqual(r1)
  expect(exportLegacy(db)).toEqual(original)
  expect(db.select().from(transactions).all()).toHaveLength(original.tx.length)
})

test('estado que não é um backup é rejeitado com "arquivo inválido"', () => {
  const db = createTestDb()
  expect(() => importState(db, { tx: [], cats: 'x' })).toThrow(/arquivo inválido/)
  expect(() => importState(db, null)).toThrow(/arquivo inválido/)
})

test('backup sem rb importa com a receber vazio', () => {
  const { rb, ...semRb } = original
  const db = createTestDb()
  importState(db, semRb)
  expect(exportLegacy(db).rb).toEqual([])
})

test('valores em reais viram centavos exatos (285, 250 + 35, 0,1 + 0,2)', () => {
  const st = { cats: [], tx: [
    { id: 'a', d: '2026-01-01', s: '', t: 'D', c: 'X', v: 285 },
    { id: 'b', d: '2026-01-01', s: '', t: 'D', c: 'X', v: 250 },
    { id: 'c', d: '2026-01-01', s: '', t: 'D', c: 'X', v: 35 },
    { id: 'd', d: '2026-01-01', s: '', t: 'D', c: 'X', v: 0.1 + 0.2 },
  ] }
  const db = createTestDb()
  importState(db, st)
  const v = Object.fromEntries(db.select().from(transactions).all().map((r) => [r.id, r.v]))
  expect(v).toEqual({ a: 28500, b: 25000, c: 3500, d: 30 })
})

test('campo desconhecido de lançamento é preservado', () => {
  const st = { cats: [], tx: [{ id: 'a', d: '2026-01-01', s: 's', t: 'D', c: 'X', v: 1, zz: 'novo', obj: { k: [1, 2] } }] }
  const db = createTestDb()
  importState(db, st)
  expect(exportLegacy(db).tx[0]).toMatchObject({ zz: 'novo', obj: { k: [1, 2] } })
})

test('importação grava uma entrada no log', () => {
  const db = createTestDb()
  importState(db, original)
  expect(db.$client.prepare("select count(*) c from log where n = 'importação'").get()).toEqual({ c: 1 })
})

describe('backup de versão antiga do app (sem as migrações v2..v7 do app antigo)', () => {
  test('é identificado, para o importador avisar que os números não vão bater com o app', () => {
    expect(legacyMigrationsMissing({ tx: [], cats: [] })).toEqual(['v2', 'v3', 'v4', 'v5', 'v6', 'v7'])
    expect(legacyMigrationsMissing({ tx: [], cats: [], meta: { v2: 1, v3: 1, v4: 1, v5: 1, v6: 1 } })).toEqual(['v7'])
  })
  test('um backup atual (exportado pelo app de hoje) não tem pendência', () => {
    expect(legacyMigrationsMissing(JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8')))).toEqual([])
  })
})
