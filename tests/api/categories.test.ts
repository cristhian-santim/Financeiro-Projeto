import { describe, test, expect } from 'vitest'
import { GET as list, POST as create } from '@/app/api/v1/categories/route'
import { PATCH, DELETE } from '@/app/api/v1/categories/[id]/route'
import { POST as merge } from '@/app/api/v1/categories/[id]/merge/route'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const row = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).get(...a) as any
const idOf = (n: string, t = 'D') => row('select id from categories where n = ? and t = ?', n, t).id
const patch = (n: string, b: unknown, rev?: number, t = 'D') => PATCH(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), params({ id: String(idOf(n, t)) }))
const mergeInto = (n: string, into: unknown, t = 'D') => merge(call('POST', '/x', ctx.token, { body: { into } }), params({ id: String(idOf(n, t)) }))

describe('listar e criar', () => {
  test('GET traz as categorias em ordem com contagem e total dos lançamentos (sem ocultos nem cancelados)', async () => {
    const r = await j(await list(call('GET', '/api/v1/categories', ctx.token)))
    expect(r.items.map((c: any) => c.n)).toEqual(['Salário V', 'Renda Extra', 'Alimentação', 'Moradia', 'Assinaturas', 'Empréstimo', 'Cartão', 'Internet', 'Outros'])
    expect(r.items.find((c: any) => c.n === 'Internet')).toMatchObject({ t: 'D', count: 12, total: 12 * 11990, rev: 1 })
    expect(r.items.find((c: any) => c.n === 'Moradia')).toMatchObject({ count: 2 })
    expect((await list(call('GET', '/x', null))).status).toBe(401)
  })
  test('POST cria com g = nome e cor da paleta; nome vazio 400; duplicada (sem diferenciar caixa, mesmo tipo) 409; mesmo nome em outro tipo vale', async () => {
    const mk = (b: object) => create(call('POST', '/x', ctx.token, { body: b }))
    const ok = await mk({ n: ' Pets ', t: 'D' })
    expect(ok.status).toBe(201)
    expect(await j(ok)).toMatchObject({ n: 'Pets', t: 'D', g: 'Pets', rev: 1 })
    expect((await mk({ n: ' ', t: 'D' })).status).toBe(400)
    expect((await mk({ n: 'PETS', t: 'D' })).status).toBe(409)
    expect((await mk({ n: 'Pets', t: 'R' })).status).toBe(201)
    expect((await mk({ n: 'X', t: 'Z' })).status).toBe(400)
  })
})

describe('renomear e mudar a cor', () => {
  test('renomear despesa atualiza lançamentos do mesmo tipo, orçamento e cartões', async () => {
    expect((await patch('Assinaturas', { n: 'Streaming' }, 1)).status).toBe(200)
    expect(row("select count(*) c from transactions where c = 'Assinaturas'").c).toBe(0)
    expect(row("select count(*) c from transactions where c = 'Streaming'").c).toBe(1)
    expect(row("select c from cards where id = 'c1'").c).toBe('Streaming')
    await patch('Alimentação', { n: 'Comida' }, 1)
    expect(row("select v from budgets where ym = '2026-01' and category = 'Comida'").v).toBe(120000)
    expect(row("select count(*) c from budgets where category = 'Alimentação'").c).toBe(0)
  })
  test('renomear não mexe em lançamentos de outro tipo com o mesmo nome', async () => {
    await create(call('POST', '/x', ctx.token, { body: { n: 'Outros', t: 'R' } }))
    const antes = row("select count(*) c from transactions where c = 'Outros' and t = 'D'").c
    await patch('Outros', { n: 'Diversos' }, 1, 'R')
    expect(row("select count(*) c from transactions where c = 'Outros' and t = 'D'").c).toBe(antes)
  })
  test('nome já usado no mesmo tipo 409; nome vazio 400; mesmo nome é no-op; sem If-Match 428; rev velha 409', async () => {
    expect((await patch('Internet', { n: 'moradia' }, 1)).status).toBe(409)
    expect((await patch('Internet', { n: ' ' }, 1)).status).toBe(400)
    expect((await patch('Internet', { n: 'Internet' }, 1)).status).toBe(200)
    expect((await patch('Internet', { c: '#112233' })).status).toBe(428)
    expect((await patch('Internet', { c: '#112233' }, 9)).status).toBe(409)
    const r = await patch('Internet', { c: '#112233' }, 1)
    expect((await j(r)).c).toBe('#112233')
  })
})

describe('cascatas sobem a rev dos lançamentos (um editor aberto não sobrescreve em silêncio)', () => {
  const revs = (c: string) => ctx.db.$client.prepare('select id, rev from transactions where c = ? order by id').all(c) as { id: string; rev: number }[]
  test('renomear a categoria sobe a rev só dos lançamentos que mudaram; o PATCH com a rev antiga dá 409', async () => {
    const antes = revs('Assinaturas')
    expect(antes.length).toBeGreaterThan(0)
    await patch('Assinaturas', { n: 'Streaming' }, 1)
    const depois = revs('Streaming')
    expect(depois.map((r) => r.rev)).toEqual(antes.map((r) => r.rev + 1))
    const stale = await (await import('@/app/api/v1/transactions/[id]/route')).PATCH(call('PATCH', '/x', ctx.token, { body: { s: 'x', c: 'Assinaturas' }, ifMatch: antes[0].rev }), params({ id: antes[0].id }))
    expect(stale.status).toBe(409)
  })
  test('mesclar sobe a rev dos lançamentos movidos', async () => {
    const antes = revs('Moradia')
    await mergeInto('Moradia', 'Alimentação')
    const movidos = ctx.db.$client.prepare(`select id, rev from transactions where id in (${antes.map(() => '?').join(',')}) order by id`).all(...antes.map((r) => r.id)) as { id: string; rev: number }[]
    expect(movidos.map((r) => r.rev)).toEqual(antes.map((r) => r.rev + 1))
  })
})

describe('mesclar', () => {
  test('move lançamentos, cartões, a receber, itens da agenda e soma o orçamento; remove a categoria', async () => {
    const r = await mergeInto('Moradia', 'Alimentação')
    expect(r.status).toBe(200)
    expect((await j(r)).moved).toBe(3)
    expect(row("select count(*) c from transactions where c = 'Moradia'").c).toBe(0)
    expect(row("select count(*) c from agenda_items where c = 'Moradia'").c).toBe(0)
    expect(row("select v from budgets where ym = '2026-01' and category = 'Alimentação'").v).toBe(120000 + 150000)
    expect(row("select count(*) c from categories where n = 'Moradia'").c).toBe(0)
  })
  test('cartões e a receber acompanham a mescla de uma despesa', async () => {
    await mergeInto('Assinaturas', 'Outros')
    expect(row("select c from cards where id = 'c1'").c).toBe('Outros')
    expect(row("select k from receivables where id = 'r2'").k).toBe('Outros')
  })
  test('destino ausente 400, inexistente 404, igual à origem 400, de outro tipo 400', async () => {
    expect((await mergeInto('Internet', undefined)).status).toBe(400)
    expect((await mergeInto('Internet', 'Nada')).status).toBe(404)
    expect((await mergeInto('Internet', 'Internet')).status).toBe(400)
    expect((await mergeInto('Internet', 'Salário V')).status).toBe(400)
  })
})

describe('excluir', () => {
  const del = (n: string, rev?: number) => DELETE(call('DELETE', '/x', ctx.token, { ifMatch: rev }), params({ id: String(idOf(n)) }))
  test('categoria com lançamentos não pode ser excluída (409 com a contagem)', async () => {
    const r = await del('Internet', 1)
    expect(r.status).toBe(409)
    expect((await j(r)).error.message).toContain('12 lançamentos')
  })
  test('sem lançamentos exclui com If-Match', async () => {
    expect((await del('Empréstimo')).status).toBe(428)
    expect((await del('Empréstimo', 1)).status).toBe(204)
    expect(row("select count(*) c from categories where n = 'Empréstimo'").c).toBe(0)
  })
})
