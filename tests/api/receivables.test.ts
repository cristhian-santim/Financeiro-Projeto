import { describe, test, expect } from 'vitest'
import { GET as list, POST as create } from '@/app/api/v1/receivables/route'
import { PATCH, DELETE } from '@/app/api/v1/receivables/[id]/route'
import { POST as receive } from '@/app/api/v1/receivables/[id]/receive/route'
import { loadGolden } from '../helpers/golden'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const { g } = loadGolden()
const L = (qs = '') => list(call('GET', `/api/v1/receivables${qs}`, ctx.token))
const row = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).get(...a) as any

describe('listar', () => {
  test('previsto e recebido do mês igualam o golden em todos os meses', async () => {
    const yms = Object.keys(g.receivables)
    expect(yms.length).toBeGreaterThan(12)
    for (const ym of yms) {
      const r = await j(await L(`?ym=${ym}`))
      expect(r.month, ym).toMatchObject({ ym, ...g.receivables[ym] })
    }
  })
  test('sem ym lista só os itens, com rev; sem token 401; ym inválido 400', async () => {
    const r = await j(await L())
    expect(r.items.map((i: any) => i.id)).toEqual(['r1', 'r2'])
    expect(r.items[0]).toMatchObject({ w: 'Glauco', v: 25000, c: 'c3', rev: 1 })
    expect(r.month).toBeUndefined()
    expect((await list(call('GET', '/x', null))).status).toBe(401)
    expect((await L('?ym=2026')).status).toBe(400)
  })
  test('por pessoa: previsto e recebido de cada uma no mês', async () => {
    const r = await j(await L('?ym=2026-02'))
    expect(r.month.byPerson).toEqual({ Glauco: { planned: 25000, received: 25000 }, Fellipe: { planned: 0, received: 3500 } })
  })
})

describe('ano', () => {
  test('o resumo do mês traz também previsto e recebido do ano da consulta (soma dos 12 meses)', async () => {
    const months = Object.keys(g.receivables).filter((k) => k.startsWith('2026-'))
    expect(months).toHaveLength(12)
    const r = await j(await L('?ym=2026-05'))
    expect(r.month.year.planned).toBe(months.reduce((s, k) => s + g.receivables[k].planned, 0))
    expect(r.month.year.received).toBe(months.reduce((s, k) => s + g.receivables[k].received, 0))
    expect(Object.keys(r.month.year.byPerson)).toEqual(Object.keys(r.month.byPerson))
    for (const [w, v] of Object.entries<any>(r.month.year.byPerson)) {
      const ms = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
      const per = await Promise.all(ms.map(async (k) => (await j(await L(`?ym=${k}`))).month.byPerson[w]))
      expect(v.planned, w).toBe(per.reduce((s, x) => s + x.planned, 0))
      expect(v.received, w).toBe(per.reduce((s, x) => s + x.received, 0))
    }
  })
})

describe('criar, alterar e excluir', () => {
  test('POST valida pessoa e valor (> 0, centavos) e aplica os padrões do app antigo', async () => {
    expect((await create(call('POST', '/x', ctx.token, { body: { v: 100 } }))).status).toBe(400)
    expect((await create(call('POST', '/x', ctx.token, { body: { w: 'Ana', v: 0 } }))).status).toBe(400)
    expect((await create(call('POST', '/x', ctx.token, { body: { w: 'Ana', v: 1.5 } }))).status).toBe(400)
    const r = await create(call('POST', '/x', ctx.token, { body: { w: ' Ana ', v: 1000, n: 0, d: '2026-09-01', k: 'Outros' } }))
    expect(r.status).toBe(201)
    const it = await j(r)
    expect(it).toMatchObject({ w: 'Ana', s: 'Ana', v: 1000, m: true, n: 0, d: '2026-09-01', k: 'Outros', rev: 1 })
    expect(it.id.startsWith('r')).toBe(true)
    const parcelado = await j(await create(call('POST', '/x', ctx.token, { body: { w: 'Bia', v: 500, n: 3, d: '2026-09-01' } })))
    expect(parcelado.m).toBe(false)
  })
  test('renomear a pessoa sobe a rev dos lançamentos atualizados', async () => {
    const antes = ctx.db.$client.prepare("select id, rev from transactions where rw = 'Glauco' order by id").all() as { id: string; rev: number }[]
    await PATCH(call('PATCH', '/x', ctx.token, { body: { w: 'Glauco III' }, ifMatch: 1 }), params({ id: 'r1' }))
    const depois = ctx.db.$client.prepare("select id, rev from transactions where rw = 'Glauco III' order by id").all() as { id: string; rev: number }[]
    expect(depois.map((r) => r.rev)).toEqual(antes.map((r) => r.rev + 1))
  })
  test('PATCH renomear a pessoa atualiza rw dos lançamentos; exige If-Match', async () => {
    expect((await PATCH(call('PATCH', '/x', ctx.token, { body: { w: 'G2' } }), params({ id: 'r1' }))).status).toBe(428)
    const r = await PATCH(call('PATCH', '/x', ctx.token, { body: { w: 'Glauco II' }, ifMatch: 1 }), params({ id: 'r1' }))
    expect(r.status).toBe(200)
    expect(row("select count(*) c from transactions where rw = 'Glauco'").c).toBe(0)
    expect(row("select count(*) c from transactions where rw = 'Glauco II'").c).toBe(1)
  })
  test('PATCH com valor negativo ou pessoa vazia dá 400; rev velha dá 409', async () => {
    expect((await PATCH(call('PATCH', '/x', ctx.token, { body: { v: -1 }, ifMatch: 1 }), params({ id: 'r1' }))).status).toBe(400)
    expect((await PATCH(call('PATCH', '/x', ctx.token, { body: { w: '  ' }, ifMatch: 1 }), params({ id: 'r1' }))).status).toBe(400)
    expect((await PATCH(call('PATCH', '/x', ctx.token, { body: { v: 1 }, ifMatch: 3 }), params({ id: 'r1' }))).status).toBe(409)
  })
  test('DELETE exige If-Match; 204 e depois 404', async () => {
    expect((await DELETE(call('DELETE', '/x', ctx.token), params({ id: 'r2' }))).status).toBe(428)
    expect((await DELETE(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ id: 'r2' }))).status).toBe(204)
    expect((await DELETE(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ id: 'r2' }))).status).toBe(404)
  })
})

describe('registrar recebimento', () => {
  const rec = (id: string, b: unknown) => receive(call('POST', '/x', ctx.token, { body: b }), params({ id }))
  test('valor 0 ou negativo dá 400; item inexistente 404', async () => {
    expect((await rec('r1', { value: 0 })).status).toBe(400)
    expect((await rec('r1', { value: -5 })).status).toBe(400)
    expect((await rec('nada', { value: 100 })).status).toBe(404)
  })
  test('cria a receita ligada à pessoa e entra no recebido do mês', async () => {
    const antes = (await j(await L('?ym=2026-09'))).month.received
    const r = await rec('r1', { value: 25000, date: '2026-09-05' })
    expect(r.status).toBe(201)
    expect(await j(r)).toMatchObject({ s: 'Glauco', t: 'R', c: 'Renda Extra', v: 25000, rw: 'Glauco', pe: 'Casa', d: '2026-09-05' })
    expect((await j(await L('?ym=2026-09'))).month.received).toBe(antes + 25000)
  })
  test('sem data usa hoje', async () => {
    expect((await j(await rec('r1', { value: 100 }))).d).toBe('2026-12-14')
  })
})
