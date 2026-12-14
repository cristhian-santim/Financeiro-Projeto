import { describe, test, expect } from 'vitest'
import { POST as batch } from '@/app/api/v1/transactions/batch/route'
import { POST as pay } from '@/app/api/v1/agenda/occurrences/[key]/pay/route'
import { POST as undo } from '@/app/api/v1/agenda/occurrences/[key]/undo/route'
import { POST as cancel } from '@/app/api/v1/agenda/occurrences/[key]/cancel/route'
import { call, params, useFixtureDb, TODAY } from '../helpers/api'

const ctx = useFixtureDb()
const row = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).get(...a) as any
const B = (b: unknown) => batch(call('POST', '/api/v1/transactions/batch', ctx.token, { body: b }))
const key = (k: string) => encodeURIComponent(k)
const P = (k: string, b: unknown, token: string | null = ctx.token) => pay(call('POST', `/api/v1/agenda/occurrences/${key(k)}/pay`, token, { body: b }), params({ key: key(k) }))
const U = (k: string) => undo(call('POST', `/api/v1/agenda/occurrences/${key(k)}/undo`, ctx.token), params({ key: key(k) }))
const C = (k: string) => cancel(call('POST', `/api/v1/agenda/occurrences/${key(k)}/cancel`, ctx.token), params({ key: key(k) }))
const occ = (k: string) => row('select * from agenda_occurrences where key = ?', k)

describe('lote', () => {
  test('sem token dá 401', async () => {
    expect((await batch(call('POST', '/api/v1/transactions/batch', null, { body: { ids: ['t1'], action: 'delete' } }))).status).toBe(401)
  })
  test('um id inexistente derruba o lote inteiro: 404 e nada muda', async () => {
    const r = await B({ ids: ['t1', 't2', 't3', 'fantasma'], action: 'status', value: 'pend' })
    expect(r.status).toBe(404)
    expect(row("select count(*) c from transactions where ps = 'pend' and id in ('t1','t2','t3')").c).toBe(0)
    expect(row("select count(*) c from log where app = 'planilha'").c).toBe(0)
  })
  test('status: pendente, pago (limpa ps/pv e grava pd) e cancelado', async () => {
    await B({ ids: ['t1', 't2'], action: 'status', value: 'pend' })
    expect(row("select ps, pv from transactions where id = 't1'")).toEqual({ ps: 'pend', pv: null })
    await B({ ids: ['t1'], action: 'status', value: 'paid' })
    expect(row("select ps, pv, pd from transactions where id = 't1'")).toEqual({ ps: null, pv: null, pd: TODAY })
    await B({ ids: ['t2'], action: 'status', value: 'cancel' })
    expect(row("select ps from transactions where id = 't2'").ps).toBe('cancel')
  })
  test('cada lançamento alterado sobe a rev', async () => {
    await B({ ids: ['t1'], action: 'status', value: 'pend' })
    expect(row("select rev from transactions where id = 't1'").rev).toBe(2)
  })
  test('categoria só muda lançamentos do mesmo tipo e limpa dv; devolve a contagem', async () => {
    ctx.db.$client.prepare("update transactions set dv = 'x' where id = 't2'").run()
    const r = await (await B({ ids: ['t1', 't2'], action: 'category', category: 'Outros', type: 'D' })).json()
    expect(r.updated).toBe(1)
    expect(row("select c, dv from transactions where id = 't2'")).toEqual({ c: 'Outros', dv: null })
    expect(row("select c from transactions where id = 't1'").c).toBe('Salário V')
  })
  test('pessoa é atribuída a todos', async () => {
    await B({ ids: ['t1', 't2'], action: 'person', person: 'Cristhian' })
    expect(row("select count(*) c from transactions where pe = 'Cristhian'").c).toBe(2)
  })
  test('ação inválida dá 400', async () => {
    expect((await B({ ids: ['t1'], action: 'xyz' })).status).toBe(400)
    expect((await B({ ids: [], action: 'delete' })).status).toBe(400)
  })
  test('excluir em lote limpa o status da ocorrência ligada', async () => {
    ctx.db.$client.prepare("update transactions set ag = 'g1|2026-03' where id = 't7'").run()
    ctx.db.$client.prepare("update agenda_occurrences set s = 'paid', tx = 't7' where key = 'g1|2026-03'").run()
    expect((await B({ ids: ['t7', 't1'], action: 'delete' })).status).toBe(200)
    expect(occ('g1|2026-03')).toMatchObject({ s: null, tx: null, value_override: 510055 })
    expect(row("select count(*) c from transactions where id in ('t7','t1')").c).toBe(0)
  })
})

describe('pagar, desfazer e cancelar ocorrências', () => {
  test('pagar com lançamento do mês que casa: liga, ajusta data e valor, marca pago', async () => {
    const r = await P('g1|2026-03', { date: '2026-03-06', value: 510055 })
    expect(r.status).toBe(200)
    expect(row("select d, v, ps, ag, pd from transactions where id = 't7'")).toEqual({ d: '2026-03-06', v: 510055, ps: null, ag: 'g1|2026-03', pd: '2026-03-06' })
    expect(occ('g1|2026-03')).toMatchObject({ s: 'paid', d: '2026-03-06', v: 510055, tx: 't7', cr: 0 })
  })
  test('pagar sem lançamento que case cria o lançamento ligado à agenda', async () => {
    await P('g3|2026-02', { date: '2026-02-10', value: 40000 })
    expect(row("select s, c, t, v, pe, pd from transactions where ag = 'g3|2026-02'")).toEqual({ s: 'IPTU', c: 'Moradia', t: 'D', v: 40000, pe: 'Casa', pd: '2026-02-10' })
    expect(occ('g3|2026-02')).toMatchObject({ s: 'paid', cr: 1 })
  })
  test('pagamento parcial grava ps=part e pv no lançamento e status part', async () => {
    await P('g2|2026-04', { date: '2026-04-20', value: 60000, partial: true })
    expect(row("select ps, pv, pd from transactions where ag = 'g2|2026-04'")).toEqual({ ps: 'part', pv: 60000, pd: '2026-04-20' })
    expect(occ('g2|2026-04').s).toBe('part')
  })
  test('parcial com valor igual ao total vira pagamento integral', async () => {
    await P('g3|2026-02', { date: '2026-02-10', value: 40000, partial: true })
    expect(occ('g3|2026-02').s).toBe('paid')
  })
  test('parcial seguido de "quitar o restante" atualiza o mesmo lançamento: a despesa não é contada duas vezes', async () => {
    await P('g3|2026-02', { date: '2026-02-05', value: 10000, partial: true })
    const r = await P('g3|2026-02', { date: '2026-02-10', value: 40000 })
    expect(r.status).toBe(200)
    expect(row("select count(*) c from transactions where ag = 'g3|2026-02'").c).toBe(1)
    expect(row("select v, ps, pv, pd from transactions where ag = 'g3|2026-02'")).toEqual({ v: 40000, ps: null, pv: null, pd: '2026-02-10' })
    expect(occ('g3|2026-02')).toMatchObject({ s: 'paid', cr: 1 })
    // desfazer remove o lançamento que o pagamento criou: não sobra o parcial solto
    expect((await U('g3|2026-02')).status).toBeLessThan(300)
    expect(row("select count(*) c from transactions where ag = 'g3|2026-02'").c).toBe(0)
  })
  test('pagar duas vezes a mesma ocorrência: a segunda dá 409 e nada é criado', async () => {
    expect((await P('g3|2026-02', { date: '2026-02-10', value: 40000 })).status).toBe(200)
    const r = await P('g3|2026-02', { date: '2026-02-11', value: 40000 })
    expect(r.status).toBe(409)
    expect(row("select count(*) c from transactions where ag = 'g3|2026-02'").c).toBe(1)
    expect(row("select count(*) c from log where n = 'IPTU'").c).toBe(1)
  })
  test('desfazer pagamento que criou o lançamento remove o lançamento', async () => {
    await P('g3|2026-02', { date: '2026-02-10', value: 40000 })
    expect((await U('g3|2026-02')).status).toBe(200)
    expect(row("select count(*) c from transactions where ag = 'g3|2026-02'").c).toBe(0)
    expect(occ('g3|2026-02')).toBeUndefined()
  })
  test('desfazer pagamento de lançamento existente o devolve a pendente e solta da agenda; mantém valor sobrescrito', async () => {
    await P('g1|2026-03', { date: '2026-03-06', value: 510055 })
    await U('g1|2026-03')
    expect(row("select ps, ag from transactions where id = 't7'")).toEqual({ ps: 'pend', ag: null })
    expect(occ('g1|2026-03')).toMatchObject({ s: null, value_override: 510055 })
  })
  test('fatura paga marca pagos os lançamentos de cartão pendentes do mês e o desfazer os restaura', async () => {
    ctx.db.$client.prepare("update transactions set ps = 'pend' where id = (select id from transactions where p = 'c1')").run()
    await P('fatura|2026-07', { date: '2026-07-28', value: 100000 })
    expect(row("select ps, pd from transactions where p = 'c1'")).toEqual({ ps: null, pd: '2026-07-28' })
    await U('fatura|2026-07')
    expect(row("select ps from transactions where p = 'c1'").ps).toBe('pend')
  })
  test('cancelar marca a ocorrência como cancelada; desfazer limpa', async () => {
    await C('g3|2026-02')
    expect(occ('g3|2026-02').s).toBe('cancel')
    await U('g3|2026-02')
    expect(occ('g3|2026-02')).toBeUndefined()
  })
  test('ocorrência inexistente dá 404; data inválida e valor negativo dão 400; sem token 401', async () => {
    expect((await P('nada|2026-01', { date: '2026-01-01', value: 1 })).status).toBe(404)
    expect((await P('g1|2026-03', { date: 'ontem', value: 1 })).status).toBe(400)
    expect((await P('g1|2026-03', { date: '2026-03-01', value: -5 })).status).toBe(400)
    expect((await P('g1|2026-03', { date: '2026-03-01', value: 1 }, null)).status).toBe(401)
    expect((await U('g1|2026-03')).status).toBe(404)
  })
  test('falha no meio não deixa meia escrita: data inválida não altera nada', async () => {
    await P('g1|2026-03', { date: 'ontem', value: 1 })
    expect(row("select ag from transactions where id = 't7'").ag).toBeNull()
    expect(occ('g1|2026-03')).toMatchObject({ s: null })
  })
})
