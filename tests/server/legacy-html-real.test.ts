import { describe, expect, test } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { extractLegacyState } from '@/server/import/fromLegacyHtml'
import { createTestDb } from '@/server/db'
import { importState, legacyMigrationsMissing } from '@/server/import/importState'
import { exportLegacy } from '@/server/import/exportLegacy'

// O HTML de verdade tem dados reais: não está no git. Roda só se existir (como a paridade).
const dir = process.env.FINANCEIRO_DATA_DIR ?? path.join(os.homedir(), 'Documents', 'meu-financeiro-dados')
const HTML = process.env.FINANCEIRO_LEGACY_HTML ?? path.join(dir, 'Meu-Financeiro.legacy.html')
const MIGRADO = path.join(dir, 'seed-migrado.json')

describe.skipIf(!fs.existsSync(HTML))('HTML real do app antigo', () => {
  const state = () => extractLegacyState(fs.readFileSync(HTML, 'utf8'))
  test('extrai com todas as migrações e importa sem erro', () => {
    const s = state()
    expect(legacyMigrationsMissing(s)).toEqual([])
    const r = importState(createTestDb(), s)
    expect(r.transactions).toBe(s.tx.length)
    expect(r.transactions).toBeGreaterThan(1000)
  })
  test.skipIf(!fs.existsSync(MIGRADO))('dá o mesmo estado do seed já migrado (conferido na paridade): mesmas contagens e mesmos valores em centavos', () => {
    const a = state(), b = JSON.parse(fs.readFileSync(MIGRADO, 'utf8'))
    for (const k of ['cats', 'tx', 'cards', 'dev', 'rb']) expect(a[k].length, k).toBe(b[k].length)
    const sum = (s: any) => Math.round(s.tx.reduce((x: number, t: any) => x + t.v * 100, 0))
    expect(sum(a)).toBe(sum(b))
    expect(Object.keys(a.ag?.st ?? {}).length).toBe(Object.keys(b.ag?.st ?? {}).length)
  })
  test('importar e exportar de volta devolve o mesmo estado', () => {
    const db = createTestDb()
    importState(db, state())
    const out = exportLegacy(db)
    const db2 = createTestDb()
    importState(db2, out)
    expect(exportLegacy(db2)).toEqual(out)
  })
})
