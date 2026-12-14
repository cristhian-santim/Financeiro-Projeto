import { describe, expect, test } from 'vitest'
import fs from 'node:fs'
import { createTestDb } from '@/server/db'
import { importState } from '@/server/import/importState'
import { exportLegacy } from '@/server/import/exportLegacy'
import { categories, transactions } from '@/server/db/schema'

const base = () => JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8'))
const run = (mut: (s: any) => void) => {
  const s = base()
  mut(s)
  const db = createTestDb()
  return { db, report: importState(db, s) }
}
const fails = (mut: (s: any) => void, msg: RegExp) => {
  const s = base()
  mut(s)
  expect(() => importState(createTestDb(), s)).toThrow(msg)
}

describe('importador tolera o que falta e explica o que não serve', () => {
  test('categorias duplicadas: fica a primeira e o relatório conta as ignoradas', () => {
    const { db, report } = run((s) => s.cats.push({ ...s.cats[0] }))
    expect(db.select().from(categories).all().filter((c) => c.n === base().cats[0].n && c.t === base().cats[0].t)).toHaveLength(1)
    expect(report.categoriasDuplicadasIgnoradas).toBe(1)
  })
  test('h e sd como true/false (em vez de 1/0) importam', () => {
    const { db } = run((s) => { s.tx[0].h = true; s.tx[1].h = false })
    const rows = db.select().from(transactions).all()
    expect(rows.find((r) => r.id === base().tx[0].id)?.h).toBeTruthy()
    expect(() => exportLegacy(db)).not.toThrow()
  })
  test('valor com texto ("10,50") é recusado dizendo qual lançamento', () => {
    fails((s) => { s.tx[2].v = '10,50' }, new RegExp(`lançamento ${base().tx[2].id}.*valor`, 'i'))
  })
  test('valor numérico escrito como texto ("10.5") é aceito como número', () => {
    const { db } = run((s) => { s.tx[2].v = '10.5' })
    expect(db.select().from(transactions).all().find((r) => r.id === base().tx[2].id)?.v).toBe(1050)
  })
  test('id de lançamento repetido: erro claro com o id', () => {
    fails((s) => { s.tx[1].id = s.tx[0].id }, new RegExp(`id repetido.*${base().tx[0].id}|${base().tx[0].id}.*repetid`, 'i'))
  })
  test('loan sem pag/aportes, ag sem hol/st/v/items, bud/rb/cards/dev/log nulos: usa os padrões', () => {
    const { report } = run((s) => {
      s.loan = { rate: 1 }
      s.ag = { start: '2026-01', par: {} }
      s.bud = null; s.rb = null; s.cards = null; s.dev = null; s.log = null; s.open = null
    })
    expect(report.loan_payments).toBe(0)
    expect(report.agenda_items).toBe(0)
    expect(report.receivables).toBe(0)
  })
  test('item de lista que não é objeto (tx: [null]) é erro claro, não TypeError', () => {
    fails((s) => { s.tx.push(null) }, /lançamento \d+.*(objeto|inválid)/i)
  })
  test('entrada de log sem n importa', () => {
    const { report } = run((s) => { s.log = [{ t: 1 }] })
    expect(report.log).toBe(1)
  })
  test('nada é gravado quando a importação falha no meio (o banco anterior continua)', () => {
    const db = createTestDb()
    importState(db, base())
    const antes = db.select().from(transactions).all().length
    const s = base()
    s.tx[3].v = 'abc'
    expect(() => importState(db, s)).toThrow()
    expect(db.select().from(transactions).all()).toHaveLength(antes)
  })
})
