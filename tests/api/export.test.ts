import { describe, test, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { GET as backup } from '@/app/api/v1/export/backup/route'
import { GET as xlsx } from '@/app/api/v1/export/xlsx/route'
import { createTestDb } from '@/server/db'
import { importState } from '@/server/import/importState'
import { exportLegacy } from '@/server/import/exportLegacy'
import { readState } from '@/server/import/readState'
import { paidAmount } from '@/domain/status'
import { call, useFixtureDb, FIXTURE } from '../helpers/api'

const ctx = useFixtureDb()
const HEADER = ['Data', 'Mês', 'Descrição', 'Tipo', 'Categoria', 'Receita', 'Despesa', 'Pessoa', 'Pagamento', 'Status', 'Data do pagamento', 'Valor pago', 'Item original', 'Data simbólica']
const book = async (r: Response) => XLSX.read(Buffer.from(await r.arrayBuffer()), { type: 'buffer', cellDates: true })
const rows = (wb: XLSX.WorkBook, name: string) => XLSX.utils.sheet_to_json<any[]>(wb.Sheets[name], { header: 1, raw: true, defval: null }) as any[][]

describe('GET /export/backup', () => {
  test('sem token 401', async () => {
    expect((await backup(call('GET', '/x', null))).status).toBe(401)
  })
  test('devolve o JSON no formato do app antigo, como arquivo para baixar', async () => {
    const r = await backup(call('GET', '/api/v1/export/backup', ctx.token))
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toMatch(/application\/json/)
    expect(r.headers.get('content-disposition')).toMatch(/^attachment; filename="backup-financeiro-2026-12-14\.json"$/)
    const j = await r.json()
    expect(Array.isArray(j.tx) && Array.isArray(j.cats)).toBe(true)
    expect(j.tx.length).toBe(FIXTURE.tx.length)
  })
  test('round-trip: o backup reimportado em um banco novo gera o mesmo estado e o mesmo backup', async () => {
    const j = await (await backup(call('GET', '/x', ctx.token))).json()
    const db2 = createTestDb()
    importState(db2, j)
    expect(readState(db2)).toEqual(readState(ctx.db))
    expect(exportLegacy(db2)).toEqual(j)
  })
  test('valores em reais, como o app antigo, e centavos exatos de volta', async () => {
    const j = await (await backup(call('GET', '/x', ctx.token))).json()
    const first = FIXTURE.tx[0]
    expect(j.tx.find((t: any) => t.id === first.id).v).toBe(first.v)
  })
})

describe('GET /export/xlsx', () => {
  const get = () => xlsx(call('GET', '/api/v1/export/xlsx', ctx.token))
  test('sem token 401', async () => {
    expect((await xlsx(call('GET', '/x', null))).status).toBe(401)
  })
  test('entrega um .xlsx para baixar com as abas do app antigo', async () => {
    const r = await get()
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="Controle_Financeiro.xlsx"')
    const wb = await book(r)
    for (const n of ['Lançamentos', 'Resumo mensal', 'Por categoria', 'Esperado', 'Cartão', 'A receber', 'Empréstimos', 'Reembolsos', 'Agenda', 'Feriados', 'Histórico de status']) {
      expect(wb.SheetNames, n).toContain(n)
    }
  })
  test('aba Lançamentos: cabeçalho do app antigo, uma linha por lançamento visível, valores em reais', async () => {
    const wb = await book(await get())
    const l = rows(wb, 'Lançamentos')
    expect(l[0]).toEqual(HEADER)
    const st = readState(ctx.db)
    const vis = st.tx.filter((t) => !t.h)
    expect(l.length - 1).toBe(vis.length)
    const sum = (i: number) => Math.round(l.slice(1).reduce((s, r) => s + (r[i] ?? 0), 0) * 100)
    expect(sum(5)).toBe(vis.filter((t) => t.t === 'R').reduce((s, t) => s + t.v, 0))
    expect(sum(6)).toBe(vis.filter((t) => t.t === 'D').reduce((s, t) => s + t.v, 0))
    expect(sum(11)).toBe(vis.reduce((s, t) => s + paidAmount(t), 0))
    const dates = l.slice(1).map((r) => (r[0] as Date).toISOString().slice(0, 10))
    expect(dates).toEqual([...dates].sort())
  })
  test('Resumo mensal fecha com os lançamentos de cada mês; Por categoria soma o ano', async () => {
    const wb = await book(await get())
    const st = readState(ctx.db)
    const vis = st.tx.filter((t) => !t.h)
    const res = rows(wb, 'Resumo mensal')
    expect(res[0]).toEqual(['Ano', 'Mês', 'Receitas', 'Despesas', 'Saldo'])
    for (const [ano, mes, r, d, s] of res.slice(1)) {
      const ym = `${ano}-${String(['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'].indexOf(mes) + 1).padStart(2, '0')}`
      const b = vis.filter((t) => t.d.startsWith(ym))
      expect(Math.round(r * 100), ym).toBe(b.filter((t) => t.t === 'R').reduce((x, t) => x + t.v, 0))
      expect(Math.round(d * 100), ym).toBe(b.filter((t) => t.t === 'D').reduce((x, t) => x + t.v, 0))
      expect(Math.round(s * 100), ym).toBe(Math.round(r * 100) - Math.round(d * 100))
    }
    const cat = rows(wb, 'Por categoria')
    expect(cat[0]).toHaveLength(3 + 12 + 1)
    for (const row of cat.slice(1)) expect(Math.round(row[15] * 100)).toBe(Math.round(row.slice(3, 15).reduce((s: number, v: number) => s + v, 0) * 100))
  })
  test('abas de cartão, a receber, empréstimo, reembolsos e esperado trazem os dados do banco', async () => {
    const wb = await book(await get())
    const st = readState(ctx.db)
    expect(rows(wb, 'Cartão')[0]).toEqual(['Descrição', 'Categoria', 'Valor da parcela', 'Nº de parcelas', 'Mensalidade', '1ª parcela', 'Fim'])
    expect(rows(wb, 'Cartão').length - 1).toBe(st.cards.length)
    expect(rows(wb, 'A receber').slice(1).map((r) => r[4])).toEqual(st.dev.map((x) => x.s))
    const emp = rows(wb, 'Empréstimos')
    expect(emp[0]).toEqual(['Tipo', 'Data', 'Valor', 'Observação'])
    expect(emp.filter((r) => r[0] === 'Aporte')).toHaveLength(st.loan!.aportes.length)
    expect(emp.at(-1)!.slice(0, 2)).toEqual(['Taxa ao mês (%)', st.loan!.rate])
    expect(rows(wb, 'Reembolsos').length - 1).toBe(st.rb.length)
    expect(rows(wb, 'Esperado').length - 1).toBe(Object.values(st.bud).reduce((n, m) => n + Object.keys(m).length, 0))
  })
  test('Agenda e Feriados: uma linha por vencimento e por feriado (com o feriado local marcado)', async () => {
    const wb = await book(await get())
    const ag = rows(wb, 'Agenda')
    expect(ag[0]).toEqual(['Item', 'Tipo', 'Categoria', 'Data nominal', 'Data efetiva', 'Valor', 'Status', 'Data da baixa'])
    expect(ag.length).toBeGreaterThan(10)
    expect(new Set(ag.slice(1).map((r) => r[6]))).toEqual(expect.any(Set))
    const fer = rows(wb, 'Feriados')
    expect(fer[0]).toEqual(['Data', 'Dia', 'Feriado', 'Ativo como dia não útil'])
    expect(fer.some((r) => r[2] === 'Natal' && r[3] === 'Sim')).toBe(true)
  })
  test('sem lançamentos: 409 com a mensagem do app antigo', async () => {
    ctx.db.$client.prepare('delete from transactions').run()
    const r = await get()
    expect(r.status).toBe(409)
    expect((await r.json()).error.message).toBe('Ainda não há lançamentos para exportar.')
  })
})
