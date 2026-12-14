import { describe, expect, test } from 'vitest'
import fs from 'node:fs'
import { createTestDb } from '@/server/db'
import { importState } from '@/server/import/importState'
import { exportLegacy } from '@/server/import/exportLegacy'
import { categories, settings } from '@/server/db/schema'
import { PALETTE } from '@/domain/config'

// Formas que o app antigo realmente grava (conferidas no código do HTML): a categoria criada pela tela "Categorias"
// é `{n,t,c}` (sem `g`); `ensureCategory` cria `{n,t,c,g}`; o empréstimo vem de `mig2` com `rate: .5`.
const base = () => JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8'))
const run = (mut: (s: any) => void) => { const s = base(); mut(s); const db = createTestDb(); const report = importState(db, s); return { db, report } }
const fails = (mut: (s: any) => void, msg: RegExp) => { const s = base(); mut(s); expect(() => importState(createTestDb(), s)).toThrow(msg) }

describe('backup exportado pelo app antigo depois de uso real', () => {
  test('categoria criada pela tela Categorias (sem `g`): usa o nome como grupo, como o app novo faz', () => {
    const { db } = run((s) => { s.cats.push({ n: 'Pets', t: 'D', c: '#123456' }) })
    expect(db.select().from(categories).all().find((c) => c.n === 'Pets')).toMatchObject({ g: 'Pets', c: '#123456' })
  })
  test('categoria sem cor: pega uma da paleta; sem `t`: erro claro com o nome', () => {
    const { db } = run((s) => { s.cats.push({ n: 'Sem cor', t: 'D', g: 'Sem cor' }) })
    expect(PALETTE).toContain(db.select().from(categories).all().find((c) => c.n === 'Sem cor')!.c)
    fails((s) => s.cats.push({ n: 'Estranha', c: '#000' }), /categoria "Estranha".*tipo|categoria "Estranha".*\bt\b/i)
  })
  test('lançamento com descrição nula vira texto vazio', () => {
    const { db } = run((s) => { s.tx[0].s = null })
    expect((db.$client.prepare('select s from transactions where id = ?').get(base().tx[0].id) as any).s).toBe('')
  })
  test('empréstimo sem taxa usa 0,5 (padrão do app antigo); agenda sem início deduz do primeiro item', () => {
    const { db } = run((s) => { delete s.loan.rate; delete s.ag.start })
    const get = (k: string) => JSON.parse((db.select().from(settings).all().find((r) => r.key === k) as any).value)
    expect(get('loan.rate')).toBe(0.5)
    expect(get('ag.start')).toMatch(/^\d{4}-\d{2}$/)
  })
  test('cartão de mensalidade sem número de parcelas (n) importa com n = 0', () => {
    const { db } = run((s) => { s.cards[0].m = true; delete s.cards[0].n })
    expect((db.$client.prepare('select n from cards where id = ?').get(base().cards[0].id) as any).n).toBe(0)
  })
  test('registro sem id ganha um id estável; sem campo obrigatório, o erro diz qual registro e qual campo', () => {
    const { db } = run((s) => { delete s.dev[0].id })
    expect((db.$client.prepare('select count(*) c from devs').get() as any).c).toBe(base().dev.length)
    fails((s) => { delete s.tx[2].d }, new RegExp(`lançamento ${base().tx[2].id}.*data|lançamento ${base().tx[2].id}.*"d"`, 'i'))
    fails((s) => { s.cards[0].d = null }, /cartão .*data|cartão .*"d"/i)
    fails((s) => { delete s.ag.items[0].rule }, /item da agenda .*(regra|rule)/i)
    fails((s) => { s.loan.pag.push({ id: 'p9', v: 10 }) }, /pagamento do empréstimo .*data|pagamento do empréstimo .*"d"/i)
  })
  test('nunca sai erro cru do SQLite ("NOT NULL constraint failed") para um campo que falta', () => {
    for (const [k, mut] of [
      ['tx.t', (s: any) => delete s.tx[0].t], ['tx.c', (s: any) => delete s.tx[0].c], ['dev.w', (s: any) => delete s.dev[0].w],
      ['dev.v', (s: any) => delete s.dev[0].v], ['rb.w', (s: any) => delete s.rb[0].w], ['rb.v', (s: any) => delete s.rb[0].v],
      ['ag.n', (s: any) => delete s.ag.items[0].n], ['ag.v', (s: any) => delete s.ag.items[0].v], ['cards.v', (s: any) => delete s.cards[0].v],
      ['cards.s', (s: any) => delete s.cards[0].s], ['aporte.v', (s: any) => delete s.loan.aportes[0].v],
    ] as [string, (s: any) => void][]) {
      const s = base(); mut(s)
      let msg = ''
      try { importState(createTestDb(), s) } catch (e) { msg = (e as Error).message }
      expect(msg, k).not.toMatch(/constraint|SQLITE|NOT NULL/i)
    }
  })
  test('depois de importar, exportar e importar de novo dá o mesmo estado (inclui `g` preenchido)', () => {
    const { db } = run((s) => { s.cats.push({ n: 'Pets', t: 'D', c: '#123456' }) })
    const out = exportLegacy(db)
    expect(out.cats.find((c: any) => c.n === 'Pets').g).toBe('Pets')
    const db2 = createTestDb()
    importState(db2, out)
    expect(exportLegacy(db2)).toEqual(out)
  })
})
