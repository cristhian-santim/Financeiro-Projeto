import { describe, test, expect } from 'vitest'
import { POST as create } from '@/app/api/v1/cards/route'
import { PATCH } from '@/app/api/v1/cards/[id]/route'
import { GET as listAccts, PUT as putAccts } from '@/app/api/v1/cards/accounts/route'
import { GET as getLoan } from '@/app/api/v1/loan/route'
import { POST as addMove } from '@/app/api/v1/loan/[kind]/route'
import { GET as listLenders, POST as newLender } from '@/app/api/v1/loan/credores/route'
import { PATCH as patchLender, DELETE as delLender } from '@/app/api/v1/loan/credores/[id]/route'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const rows = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).all(...a) as any[]
const ACC = async () => j(await listAccts(call('GET', '/x', ctx.token)))
const save = async (items: unknown[], rev: number) => putAccts(call('PUT', '/x', ctx.token, { body: { items }, ifMatch: rev }))
const buy = async (b: Record<string, unknown>) => j(await create(call('POST', '/x', ctx.token, { body: { s: 'Compra', c: 'Outros', v: 10000, n: 3, ...b } })))
const patchCard = (id: string, b: unknown, rev: number) => PATCH(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), params({ id }))

describe('vários cartões', () => {
  test('lista o principal com fechamento e vencimento da agenda', async () => {
    const r = await ACC()
    expect(r.items).toHaveLength(1)
    expect(r.items[0]).toMatchObject({ id: 'principal', close: 15, due: 31 }) // a fixture usa vencimento no dia 31
  })
  test('adiciona um cartão e a compra segue o fechamento e o vencimento dele', async () => {
    const r = await ACC()
    const s = await j(await save([r.items[0], { id: '', nome: 'Cartão B', close: 5, due: 10 }], r.rev))
    const b = s.items[1]
    expect(b.id).toMatch(/^k/)
    // compra no dia 8 (depois do fechamento 5) → fatura do mês seguinte, vence dia 10
    const out = await buy({ d: '2026-12-08', cc: b.id })
    expect(out.card.d).toBe('2027-01-10')
    expect(out.card.cc).toBe(b.id)
    // no principal (fecha 15, vence 31) a mesma compra cai em dezembro
    expect((await buy({ d: '2026-12-08' })).card.d).toBe('2026-12-31')
  })
  test('mudar o vencimento move só as cobranças pendentes do cartão', async () => {
    const r = await ACC()
    const s = await j(await save([r.items[0], { id: '', nome: 'Cartão C', close: 5, due: 10 }], r.rev))
    const c = s.items.find((a: any) => a.nome === 'Cartão C')
    const out = await buy({ d: '2027-03-01', cc: c.id, n: 3 })
    const id = out.card.id
    const before = rows('select d, ps from transactions where p = ? order by d', id)
    expect(before.map((t) => t.d)).toEqual(['2027-03-10', '2027-04-10', '2027-05-10'])
    await save([s.items[0], { ...c, due: 25 }, ...s.items.slice(2)], s.rev)
    expect(rows('select d from transactions where p = ? order by d', id).map((t) => t.d)).toEqual(['2027-03-25', '2027-04-25', '2027-05-25'])
  })
  test('alterar a data da compra leva a 1ª cobrança e as parcelas junto', async () => {
    const out = await buy({ d: '2027-03-01', n: 3 }) // principal: fecha 15, vence 31 → 1ª em março
    const id = out.card.id
    expect(rows('select d from transactions where p = ? order by d', id).map((t) => t.d)).toEqual(['2027-03-31', '2027-04-30', '2027-05-31'])
    const r = await j(await patchCard(id, { pd0: '2027-03-18' }, out.card.rev)) // depois do fechamento → abril
    expect(r.d).toBe('2027-04-30')
    expect(rows('select d from transactions where p = ? order by d', id).map((t) => t.d)).toEqual(['2027-04-30', '2027-05-31', '2027-06-30'])
  })
  test('trocar a compra de cartão recalcula a fatura', async () => {
    const r = await ACC()
    const s = await j(await save([r.items[0], { id: '', nome: 'Cartão D', close: 28, due: 3 }], r.rev))
    const d = s.items.find((a: any) => a.nome === 'Cartão D')
    const out = await buy({ d: '2027-03-20', n: 2 }) // principal: depois do fechamento → abril
    const p = await j(await patchCard(out.card.id, { cc: d.id }, out.card.rev)) // D fecha 28: março, vence 3 → 2027-03-03
    expect(p.d).toBe('2027-03-03')
    expect(rows('select d from transactions where p = ? order by d', out.card.id).map((t) => t.d)).toEqual(['2027-03-03', '2027-04-03'])
  })
  test('não remove cartão com compras; valida dias e nomes repetidos', async () => {
    const r = await ACC()
    const s = await j(await save([r.items[0], { id: '', nome: 'Cartão E', close: 10, due: 15 }], r.rev))
    const e = s.items[1]
    await buy({ d: '2027-05-01', cc: e.id })
    expect((await save([s.items[0]], s.rev)).status).toBe(400)
    expect((await save([s.items[0], { ...e, due: 40 }], s.rev)).status).toBe(400)
    expect((await save([s.items[0], { ...e, nome: 'Cartão principal' }], s.rev)).status).toBe(400)
    expect((await save([s.items[0], e], s.rev + 5)).status).toBe(409)
  })
})

describe('vários credores', () => {
  const lenders = async () => j(await listLenders(call('GET', '/x', ctx.token)))
  const loan = async (credor?: string) => j(await getLoan(call('GET', `/x${credor ? `?credor=${credor}` : ''}`, ctx.token)))
  test('o credor principal continua com os aportes de antes', async () => {
    const r = await lenders()
    expect(r.items[0]).toMatchObject({ id: 'principal', nome: 'Pai', rate: 0.5 })
    expect((await loan()).aportes).toHaveLength(2)
  })
  test('novo credor tem taxa e movimentos próprios, sem mexer no principal', async () => {
    const r = await lenders()
    const created = await newLender(call('POST', '/x', ctx.token, { body: { nome: 'Banco', rate: 2 }, ifMatch: r.rev }))
    expect(created.status).toBe(201)
    const b = await j(created)
    const before = await loan()
    const mv = await addMove(call('POST', '/x', ctx.token, { body: { d: '2026-01-01', v: 100000, cr: b.id } }), params({ kind: 'aportes' }))
    expect(mv.status).toBe(201)
    const lb = await loan(b.id)
    expect(lb).toMatchObject({ rate: 2, principal: 100000, credor: { nome: 'Banco' } })
    expect(lb.aportes).toHaveLength(1)
    const after = await loan()
    expect({ p: after.principal, b: after.balance, n: after.aportes.length }).toEqual({ p: before.principal, b: before.balance, n: before.aportes.length })
    const tot = await lenders()
    expect(tot.total.principal).toBe(before.principal + 100000)
  })
  test('renomear o credor principal, mudar taxa, e remover só sem movimentos', async () => {
    let r = await lenders()
    const ren = await patchLender(call('PATCH', '/x', ctx.token, { body: { nome: 'Papai', rate: 0.8 }, ifMatch: r.rev }), params({ id: 'principal' }))
    expect(ren.status).toBe(200)
    r = await lenders()
    expect(r.items[0]).toMatchObject({ nome: 'Papai', rate: 0.8 })
    const c = await j(await newLender(call('POST', '/x', ctx.token, { body: { nome: 'Amigo' }, ifMatch: r.rev })))
    await addMove(call('POST', '/x', ctx.token, { body: { d: '2026-02-01', v: 5000, cr: c.id } }), params({ kind: 'aportes' }))
    r = await lenders()
    expect((await delLender(call('DELETE', '/x', ctx.token, { ifMatch: r.rev }), params({ id: c.id }))).status).toBe(400)
    expect((await delLender(call('DELETE', '/x', ctx.token, { ifMatch: r.rev }), params({ id: 'principal' }))).status).toBe(400)
    const e = await j(await newLender(call('POST', '/x', ctx.token, { body: { nome: 'Vazio' }, ifMatch: r.rev })))
    r = await lenders()
    expect((await delLender(call('DELETE', '/x', ctx.token, { ifMatch: r.rev }), params({ id: e.id }))).status).toBe(204)
  })
})
