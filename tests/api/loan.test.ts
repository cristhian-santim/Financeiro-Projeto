import { describe, test, expect } from 'vitest'
import { GET as getLoan } from '@/app/api/v1/loan/route'
import { PUT as putRate } from '@/app/api/v1/loan/rate/route'
import { POST as addMove } from '@/app/api/v1/loan/[kind]/route'
import { PATCH as patchMove, DELETE as delMove } from '@/app/api/v1/loan/[kind]/[id]/route'
import { loadGolden } from '../helpers/golden'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const { g } = loadGolden()
const LOAN = (ref?: string) => getLoan(call('GET', `/api/v1/loan${ref ? `?ref=${ref}` : ''}`, ctx.token))
const add = (kind: string, b: unknown) => addMove(call('POST', '/x', ctx.token, { body: b }), params({ kind }))
const patch = (kind: string, id: string, b: unknown, rev?: number) => patchMove(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), params({ kind, id }))

describe('posição', () => {
  test('GET?ref= iguala o golden (principal e saldo)', async () => {
    for (const d of ['2025-11-01', '2026-04-01', '2026-12-01', '2027-12-01']) {
      const r = await j(await LOAN(d))
      expect({ principal: r.principal, balance: r.balance }, d).toEqual(g.loan[d])
    }
  })
  test('sem ref usa hoje e devolve taxa e movimentos com rev', async () => {
    const r = await j(await LOAN())
    expect(r).toMatchObject({ rate: 0.5, rateRev: 1, ref: '2026-12-14', ...g.loan['2026-12-14'] })
    expect(r.aportes).toHaveLength(2)
    expect(r.aportes[0]).toMatchObject({ id: 'a1', v: 2741300, rev: 1 })
    expect(r.pag).toHaveLength(2)
  })
  test('sem token 401; ref inválido 400', async () => {
    expect((await getLoan(call('GET', '/x', null))).status).toBe(401)
    expect((await LOAN('ontem')).status).toBe(400)
  })
})

describe('taxa', () => {
  const put = (b: unknown, rev?: number) => putRate(call('PUT', '/x', ctx.token, { body: b, ifMatch: rev }))
  test('negativa dá 400; sem If-Match 428; rev velha 409', async () => {
    expect((await put({ rate: -1 }, 1)).status).toBe(400)
    expect((await put({ rate: 'x' }, 1)).status).toBe(400)
    expect((await put({ rate: 1 })).status).toBe(428)
    expect((await put({ rate: 1 }, 7)).status).toBe(409)
  })
  test('nova taxa muda o saldo e sobe a rev', async () => {
    const antes = (await j(await LOAN('2026-12-01'))).balance
    const r = await put({ rate: 0.7 }, 1)
    expect(r.status).toBe(200)
    expect((await j(r)).rev).toBe(2)
    expect((await j(await LOAN('2026-12-01'))).balance).toBeGreaterThan(antes)
  })
})

describe('aportes e pagamentos', () => {
  test('POST com valor 0, sem data ou tipo inválido dá 400', async () => {
    expect((await add('aportes', { d: '2026-05-01', v: 0 })).status).toBe(400)
    expect((await add('aportes', { v: 100 })).status).toBe(400)
    expect((await add('aportes', { d: '2026-05-01', v: 10.5 })).status).toBe(400)
    expect((await add('juros', { d: '2026-05-01', v: 100 })).status).toBe(404)
  })
  test('POST válido cria, muda o principal e grava log', async () => {
    const r = await add('aportes', { d: '2026-05-01', v: 100000, s: 'Reforço' })
    expect(r.status).toBe(201)
    expect(await j(r)).toMatchObject({ d: '2026-05-01', v: 100000, s: 'Reforço', rev: 1 })
    expect((await j(await LOAN('2026-12-01'))).principal).toBe(g.loan['2026-12-01'].principal + 100000)
    expect(ctx.db.$client.prepare("select count(*) c from log where app = 'planilha'").get()).toEqual({ c: 1 })
  })
  test('PATCH exige If-Match, aceita valor 0, rejeita data vazia e 409 com rev velha', async () => {
    expect((await patch('aportes', 'a2', { s: 'x' })).status).toBe(428)
    expect((await patch('aportes', 'a2', { d: '' }, 1)).status).toBe(400)
    expect((await patch('aportes', 'a2', { s: 'x' }, 5)).status).toBe(409)
    expect((await j(await patch('aportes', 'a2', { v: 0 }, 1))).v).toBe(0)
  })
  test('pagamento pendente passa a valer quando deixa de ser pendente', async () => {
    const antes = (await j(await LOAN('2026-12-31'))).principal
    await patch('payments', 'p2', { ps: null }, 1)
    expect((await j(await LOAN('2026-12-31'))).principal).toBe(antes - 50000)
  })
  test('DELETE exige If-Match, devolve 204 e depois 404', async () => {
    expect((await delMove(call('DELETE', '/x', ctx.token), params({ kind: 'aportes', id: 'a2' }))).status).toBe(428)
    expect((await delMove(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ kind: 'aportes', id: 'a2' }))).status).toBe(204)
    expect((await delMove(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ kind: 'aportes', id: 'a2' }))).status).toBe(404)
  })
})
