import { describe, test, expect, beforeEach, afterEach } from 'vitest'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createTestDb } from '@/server/db'
import { categories } from '@/server/db/schema'
import { backupNow, backupIfDue, listBackups } from '@/server/backup'

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-backup-')) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 3, 0, 0) + i * 86_400_000)
const opens = (file: string) => {
  const c = new Database(file, { readonly: true })
  try { return { integrity: c.pragma('integrity_check') as { integrity_check: string }[], cats: c.prepare('select n from categories').all() as { n: string }[] } } finally { c.close() }
}

describe('backupNow', () => {
  test('gera um banco íntegro e legível, com os dados do momento', () => {
    const db = createTestDb()
    db.insert(categories).values({ n: 'Moradia', t: 'D', g: 'Moradia', c: '#123456', position: 0, rev: 1, createdAt: 1, updatedAt: 1 }).run()
    const file = backupNow(db, dir, 14, at(0))
    expect(path.dirname(file)).toBe(dir)
    expect(path.basename(file)).toBe('financeiro-20261201-030000-000.db')
    const r = opens(file)
    expect(r.integrity).toEqual([{ integrity_check: 'ok' }])
    expect(r.cats).toEqual([{ n: 'Moradia' }])
  })
  test('depois de 16 execuções restam só as 14 mais novas', () => {
    const db = createTestDb()
    const files = Array.from({ length: 16 }, (_, i) => backupNow(db, dir, 14, at(i)))
    const left = listBackups(dir)
    expect(left).toHaveLength(14)
    expect(left.map((f) => path.join(dir, f))).toEqual(files.slice(2))
  })
  test('duas execuções no mesmo instante não se sobrescrevem e a ordem é mantida', () => {
    const db = createTestDb()
    const a = backupNow(db, dir, 14, at(0)), b = backupNow(db, dir, 14, at(0))
    expect(a).not.toBe(b)
    expect(listBackups(dir).map((f) => path.join(dir, f))).toEqual([a, b])
  })
  test('não apaga arquivos que não são backups e limpa restos de cópia interrompida', () => {
    const db = createTestDb()
    fs.writeFileSync(path.join(dir, 'anotacoes.txt'), 'x')
    fs.writeFileSync(path.join(dir, 'financeiro-20260101-000000-000.db.partial'), 'lixo')
    for (let i = 0; i < 3; i++) backupNow(db, dir, 1, at(i))
    expect(fs.readdirSync(dir).filter((f) => !f.startsWith('financeiro-')).sort()).toEqual(['anotacoes.txt'])
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.partial'))).toEqual([])
    expect(listBackups(dir)).toHaveLength(1)
  })
  test('cria a pasta se não existir e deixa o arquivo legível só pelo dono', () => {
    const sub = path.join(dir, 'a', 'b')
    const file = backupNow(createTestDb(), sub, 14, at(0))
    expect(fs.statSync(file).mode & 0o077).toBe(0)
  })
})

describe('backupIfDue', () => {
  test('faz o primeiro, pula dentro de 24 h e faz de novo depois', () => {
    const db = createTestDb()
    const t0 = new Date()
    const first = backupIfDue(db, dir, 14, t0)
    expect(first).toBeTruthy()
    expect(backupIfDue(db, dir, 14, new Date(t0.getTime() + 23 * 3_600_000))).toBeNull()
    expect(backupIfDue(db, dir, 14, new Date(t0.getTime() + 25 * 3_600_000))).toBeTruthy()
    expect(listBackups(dir)).toHaveLength(2)
  })
})
