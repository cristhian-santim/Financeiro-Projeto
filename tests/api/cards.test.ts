import { describe, test, expect } from 'vitest'
import { GET as list, POST as create } from '@/app/api/v1/cards/route'
import { PATCH, DELETE } from '@/app/api/v1/cards/[id]/route'
import { POST as materialize } from '@/app/api/v1/cards/materialize/route'
import { POST as price } from '@/app/api/v1/cards/[id]/price/route'
import { POST as installments } from '@/app/api/v1/cards/[id]/installments/route'
import { POST as count } from '@/app/api/v1/cards/[id]/count/route'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const { g } = loadGolden()
const row = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).get(...a) as any
const rows = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).all(...a) as any[]
const mat = () => materialize(call('POST', '/api/v1/cards/materialize', ctx.token))
const idp = (id: string) => params({ id })

describe('materializar cobranças', () => {
  testSynthetic('gera os mesmos lançamentos que o fill() do app antigo, e uma segunda chamada não gera nada', async () => {
    const before = new Set(rows('select id from transactions').map((r) => r.id))
    const r = await j(await mat())
    expect(r.added).toBe(g.fill.added.length)
    const novos = rows('select d, s, t, c, v, p, pe, fp, ps from transactions').filter((t) => t.p && !before.has(t.id))
    const got = rows('select id, d, s, t, c, v, p, pe, fp, ps from transactions').filter((t) => !before.has(t.id)).map(({ id, ...t }) => t)
    expect(got).toEqual(g.fill.added)
    expect(novos.length).toBeGreaterThan(0)
    expect(row('select x from cards where id = ?', 'c1').x).toBe(g.fill.x.c1)
    expect((await j(await mat())).added).toBe(0)
  })
  test('sem token 401', async () => {
    expect((await materialize(call('POST', '/x', null))).status).toBe(401)
  })
})

describe('listar e criar', () => {
  test('GET lista os cartões com rev', async () => {
    const r = await j(await list(call('GET', '/x', ctx.token)))
    expect(r.items.map((c: any) => c.id)).toEqual(['c1', 'c2', 'c3'])
    expect(r.items[0]).toMatchObject({ s: 'Netflix', v: 5590, m: true, rev: 1 })
  })
  const mk = (b: object) => create(call('POST', '/x', ctx.token, { body: b }))
  test('compra até o dia de fechamento entra na fatura do mês; depois do fechamento, na do mês seguinte', async () => {
    const a = await j(await mk({ s: 'Sofá', v: 100000, n: 4, d: '2026-12-10', c: 'Moradia' }))
    expect(a.card).toMatchObject({ s: 'Sofá', v: 100000, n: 4, d: '2026-12-31', m: false, pe: 'Casa', rev: 1 })
    expect(a.card.id.startsWith('c')).toBe(true)
    const b = await j(await mk({ s: 'Mesa', v: 50000, n: 2, d: '2026-12-20', c: 'Moradia' }))
    expect(b.card.d).toBe('2027-01-31')
  })
  test('cria as cobranças (a vencer ficam pendentes) e o item a receber da pessoa', async () => {
    const r = await j(await mk({ s: 'Sofá', v: 100000, n: 4, d: '2026-12-10', c: 'Moradia', rw: 'Ana', rx: 25000 }))
    expect(r.charges).toBe(4)
    const tx = rows('select d, s, ps, v from transactions where p = ? order by d', r.card.id)
    expect(tx.map((t) => t.s)).toEqual(['Sofá (1/4)', 'Sofá (2/4)', 'Sofá (3/4)', 'Sofá (4/4)'])
    expect(tx.map((t) => t.d)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
    expect(tx.every((t) => t.ps === 'pend' && t.v === 100000)).toBe(true)
    expect(r.receivable).toMatchObject({ w: 'Ana', s: 'Sofá', v: 25000, c: r.card.id, k: 'Moradia' })
  })
  test('total divide pelas parcelas; mensalidade (m) tem n = 0', async () => {
    expect((await j(await mk({ s: 'TV', total: 90000, n: 3, d: '2026-12-01', c: 'Outros' }))).card.v).toBe(30000)
    const m = await j(await mk({ s: 'Spotify', v: 2190, m: true, d: '2026-12-01', c: 'Assinaturas' }))
    expect(m.card).toMatchObject({ n: 0, m: true })
  })
  test.each([
    ['sem descrição', { v: 100, d: '2026-12-01', c: 'X' }],
    ['sem valor nem total', { s: 'A', d: '2026-12-01', c: 'X' }],
    ['sem categoria', { s: 'A', v: 100, d: '2026-12-01' }],
    ['data inválida', { s: 'A', v: 100, d: 'ontem', c: 'X' }],
    ['valor decimal', { s: 'A', v: 10.5, d: '2026-12-01', c: 'X' }],
  ])('rejeita %s com 400', async (_n, b) => {
    expect((await mk(b)).status).toBe(400)
  })
})

describe('alterar', () => {
  const patch = (id: string, b: unknown, rev?: number) => PATCH(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), idp(id))
  test('renomear mantém o sufixo (k/n) nos lançamentos e atualiza o a receber ligado', async () => {
    await mat()
    expect((await patch('c2', { s: 'Freezer' }, 1)).status).toBe(200)
    expect(rows("select s from transactions where p = 'c2' order by d").map((t) => t.s)[0]).toBe('Freezer (1/10)')
    await patch('c3', { s: 'Gl' }, 1)
    expect(row("select s from receivables where id = 'r1'").s).toBe('Gl')
  })
  test('mudar a categoria move os lançamentos do cartão e a categoria do a receber', async () => {
    await mat()
    await patch('c3', { c: 'Outros' }, 1)
    expect(row("select count(*) c from transactions where p = 'c3' and c = 'Outros'").c).toBe(12)
    expect(row("select k from receivables where id = 'r1'").k).toBe('Outros')
  })
  test('mudar o valor só altera os lançamentos pendentes', async () => {
    await mat()
    await patch('c1', { v: 6000 }, 1)
    expect(row("select count(*) c from transactions where p = 'c1' and ps = 'pend' and v <> 6000").c).toBe(0)
    expect(row("select count(*) c from transactions where p = 'c1' and (ps is null) and v = 6000").c).toBe(0)
  })
  test('encerrar uma mensalidade (e = AAAA-MM) apaga as cobranças dos meses seguintes e mantém as até lá', async () => {
    const m = await j(await create(call('POST', '/x', ctx.token, { body: { s: 'Spotify', v: 2190, m: true, d: '2026-12-01', c: 'Assinaturas' } })))
    const id = m.card.id
    expect(row('select count(*) c from transactions where p = ?', id).c).toBeGreaterThan(6)
    expect((await patch(id, { e: '2027-03' }, 1)).status).toBe(200)
    const left = rows('select substr(d, 1, 7) ym from transactions where p = ? order by d', id).map((r) => r.ym)
    expect(left.at(0)).toBe('2026-12')
    expect(left.at(-1)).toBe('2027-03')
    expect(left).toHaveLength(4)
  })
  test('valor 0, descrição vazia, campo desconhecido 400; sem If-Match 428; rev velha 409', async () => {
    expect((await patch('c1', { v: 0 }, 1)).status).toBe(400)
    expect((await patch('c1', { s: ' ' }, 1)).status).toBe(400)
    expect((await patch('c1', { zz: 1 }, 1)).status).toBe(400)
    expect((await patch('c1', { s: 'x' })).status).toBe(428)
    expect((await patch('c1', { s: 'x' }, 7)).status).toBe(409)
    expect((await patch('nada', { s: 'x' }, 1)).status).toBe(404)
  })
})

describe('preço, parcelas, contar cobrança e excluir', () => {
  testSynthetic('novo preço vale a partir do mês indicado, só nos pendentes', async () => {
    await mat()
    const r = await price(call('POST', '/x', ctx.token, { body: { value: 7000, from: '2027-01' } }), idp('c1'))
    expect(r.status).toBe(200)
    expect(JSON.parse(row("select vh from cards where id = 'c1'").vh)).toEqual([{ m: '2027-01', v: 7000 }])
    expect(row("select count(*) c from transactions where p = 'c1' and ps = 'pend' and d >= '2027-01' and v <> 7000").c).toBe(0)
    expect(row("select count(*) c from transactions where p = 'c1' and d < '2027-01' and v = 7000").c).toBe(0)
  })
  test('preço inválido 400', async () => {
    expect((await price(call('POST', '/x', ctx.token, { body: { value: 0, from: '2027-01' } }), idp('c1'))).status).toBe(400)
    expect((await price(call('POST', '/x', ctx.token, { body: { value: 100, from: '27' } }), idp('c1'))).status).toBe(400)
  })
  testSynthetic('aumentar as parcelas atualiza o sufixo e lança as que faltam', async () => {
    await mat()
    const r = await installments(call('POST', '/x', ctx.token, { body: { n: 12 } }), idp('c2'))
    expect(r.status).toBe(200)
    expect(row("select n, x from cards where id = 'c2'")).toEqual({ n: 12, x: '2026-12' })
    const tx = rows("select s from transactions where p = 'c2' order by d")
    expect(tx).toHaveLength(12)
    expect(tx[0].s).toBe('Geladeira (1/12)')
    expect(tx[11].s).toBe('Geladeira (12/12)')
  })
  test('mesmo número de parcelas não faz nada; valor inválido 400', async () => {
    expect((await j(await installments(call('POST', '/x', ctx.token, { body: { n: 10 } }), idp('c2')))).changed).toBe(false)
    expect((await installments(call('POST', '/x', ctx.token, { body: { n: 'x' } }), idp('c2'))).status).toBe(400)
  })
  testSynthetic('contar cobrança lança a parcela do mês no vencimento da fatura', async () => {
    const r = await count(call('POST', '/x', ctx.token, { body: { ym: '2026-03' } }), idp('c2'))
    expect(r.status).toBe(201)
    expect(await j(r)).toMatchObject({ s: 'Geladeira (3/10)', d: '2026-03-31', v: 33333, c: 'Cartão', p: 'c2', fp: 'crédito', t: 'D' })
    expect((await count(call('POST', '/x', ctx.token, { body: { ym: 'x' } }), idp('c2'))).status).toBe(400)
  })
  test('excluir remove o cartão, suas cobranças e o a receber ligado', async () => {
    await mat()
    expect((await DELETE(call('DELETE', '/x', ctx.token), idp('c3'))).status).toBe(428)
    expect((await DELETE(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), idp('c3'))).status).toBe(204)
    expect(row("select count(*) c from transactions where p = 'c3'").c).toBe(0)
    expect(row("select count(*) c from receivables where c = 'c3'").c).toBe(0)
    expect(row("select count(*) c from cards where id = 'c3'").c).toBe(0)
    expect((await DELETE(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), idp('c3'))).status).toBe(404)
  })
})
