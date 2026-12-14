import { describe, expect, test } from 'vitest'
import fs from 'node:fs'
import { extractLegacyState } from '@/server/import/fromLegacyHtml'
import { createTestDb } from '@/server/db'
import { importState, legacyMigrationsMissing } from '@/server/import/importState'
import { fakeLegacyHtml } from '../helpers/legacyHtml'

const seed = () => ({ cats: [{ n: 'Mercado', t: 'D', c: '#111', g: 'Mercado' }], tx: [{ id: 't1', d: '2026-01-05', s: 'Pão', t: 'D', c: 'Mercado', v: 10.5, pe: 'Casa', fp: '' }], bud: {}, cards: [], dev: [], open: {}, ref: {} })

describe('extrair os dados de dentro do HTML do app antigo', () => {
  test('lê o seed, aplica as migrações e devolve o mesmo JSON do botão de backup', () => {
    const s = extractLegacyState(fakeLegacyHtml(seed()))
    expect(s.tx).toHaveLength(1)
    expect(s.tx[0].v).toBe(10.5)
    expect(legacyMigrationsMissing(s)).toEqual([]) // v2..v7 aplicadas
    expect(s.cfg).toMatchObject({ bkd: 7 })
    expect(s.rb).toEqual([])
  })
  test('o resultado importa no banco', () => {
    const db = createTestDb()
    const r = importState(db, extractLegacyState(fakeLegacyHtml(seed())))
    expect(r.transactions).toBe(1)
  })
  test('HTML que não é o app antigo: erro claro', () => {
    expect(() => extractLegacyState('<html><body>oi</body></html>')).toThrow(/não parece ser o Meu Financeiro antigo/i)
  })
  test('o script roda isolado: sem process, require nem arquivos', () => {
    const evil = fakeLegacyHtml(seed(), "function mig6(){ S.meta.v6=1; globalThis.leak = typeof process + typeof require; }")
    // o resultado não carrega o vazamento e o script não enxerga o Node
    const s = extractLegacyState(evil)
    expect(s.leak).toBeUndefined()
    const evil2 = fakeLegacyHtml(seed(), "function mig6(){ process.exit(1) }")
    expect(() => extractLegacyState(evil2)).toThrow(/process|não foi possível/i)
  })
  test('script que nunca termina é interrompido', () => {
    const loop = fakeLegacyHtml(seed(), 'function mig6(){ while(true){} }')
    expect(() => extractLegacyState(loop, { timeoutMs: 300 })).toThrow(/demorou|tempo/i)
  })
})
