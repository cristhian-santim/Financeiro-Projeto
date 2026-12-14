import { describe, test, expect } from 'vitest'
import { GET as listOcc } from '@/app/api/v1/agenda/occurrences/route'
import { PUT as putValue } from '@/app/api/v1/agenda/occurrences/[key]/value/route'
import { GET as getParams, PUT as putParams } from '@/app/api/v1/agenda/params/route'
import { GET as ics } from '@/app/api/v1/agenda/calendar.ics/route'
import { GET as listItems, POST as createItem } from '@/app/api/v1/agenda/items/route'
import { GET as getItem, PATCH as patchItem, DELETE as delItem } from '@/app/api/v1/agenda/items/[id]/route'
import { GET as listHol } from '@/app/api/v1/agenda/holidays/route'
import { POST as addExtra } from '@/app/api/v1/agenda/holidays/extra/route'
import { DELETE as delExtra } from '@/app/api/v1/agenda/holidays/extra/[date]/route'
import { POST as holSwitch } from '@/app/api/v1/agenda/holidays/[date]/[state]/route'
import { loadGolden } from '../helpers/golden'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const { g } = loadGolden()
const OCC = (qs: string) => listOcc(call('GET', `/api/v1/agenda/occurrences${qs}`, ctx.token))

describe('ocorrências', () => {
  test('GET do intervalo inteiro iguala o golden', async () => {
    const r = await j(await OCC('?from=2026-01&to=2027-12'))
    const got: Record<string, any[]> = {}
    for (const o of r.items) (got[o.key.split('|')[1]] ??= []).push({ key: o.key, v: o.v, nom: o.nom, ef: o.ef, status: o.status, fat: o.fat })
    expect(Object.keys(got).length).toBeGreaterThan(12)
    for (const ym of Object.keys(got)) expect(got[ym], ym).toEqual(g.occurrences[ym])
  })
  test('cada ocorrência traz o valor/data da baixa (pv, pd) e o lançamento que já a cobre (match)', async () => {
    const r = await j(await OCC('?from=2026-01&to=2027-12'))
    for (const o of r.items) {
      expect(o).toHaveProperty('pd')
      expect(o).toHaveProperty('pv')
      expect(o).toHaveProperty('match')
      expect(Number.isInteger(o.rev) && o.rev >= 0).toBe(true) // rev da linha de valor (0 = ainda não existe), para o If-Match do PUT /value
      if (o.status === 'paid' || o.status === 'part') expect(o.pv).toEqual(expect.any(Number))
      else expect(o.pv).toBeNull()
      if (o.fat) expect(o.match).toBeNull()
      if (o.match) expect(o.match).toMatchObject({ id: expect.any(String), v: expect.any(Number) })
    }
    expect(r.items.some((o: any) => o.pv !== null)).toBe(true)
    expect(r.items.find((o: any) => o.key === 'g1|2026-03').rev).toBe(1)
  })
  test('sem token 401; intervalo maior que 120 meses 400', async () => {
    expect((await listOcc(call('GET', '/api/v1/agenda/occurrences', null))).status).toBe(401)
    expect((await OCC('?from=2000-01&to=2030-12')).status).toBe(400)
  })
  test('PUT do valor sobrescreve numa ocorrência que já tem linha (If-Match = rev) e exige centavos inteiros', async () => {
    const put = (k: string, b: unknown, ifm?: string | number) => putValue(call('PUT', '/x', ctx.token, { body: b, ifMatch: ifm }), params({ key: encodeURIComponent(k) }))
    expect((await put('g1|2026-03', { value: 100 })).status).toBe(428)
    expect((await put('g1|2026-03', { value: 100 }, 9)).status).toBe(409)
    expect((await put('g1|2026-03', { value: 12.5 }, 1)).status).toBe(400)
    expect((await put('g1|2026-03', { value: -1 }, 1)).status).toBe(400)
    const ok = await put('g1|2026-03', { value: 520000 }, 1)
    expect(ok.status).toBe(200)
    expect(ok.headers.get('etag')).toBe('"2"')
    const r = await j(await OCC('?from=2026-03&to=2026-03'))
    expect(r.items.find((o: any) => o.key === 'g1|2026-03').v).toBe(520000)
  })
  test('PUT do valor numa ocorrência sem linha usa If-Match "0" e cria', async () => {
    const put = (ifm: string | number) => putValue(call('PUT', '/x', ctx.token, { body: { value: 99900 }, ifMatch: ifm }), params({ key: encodeURIComponent('g2|2026-05') }))
    expect((await put(0)).status).toBe(200)
    expect((await put(0)).status).toBe(409)
    expect((await put(1)).status).toBe(200)
  })
  test('PUT do valor numa ocorrência que não existe dá 404', async () => {
    const r = await putValue(call('PUT', '/x', ctx.token, { body: { value: 1 }, ifMatch: 0 }), params({ key: encodeURIComponent('nada|2026-05') }))
    expect(r.status).toBe(404)
  })
})

describe('parâmetros', () => {
  const put = (b: unknown, ifm?: string | number) => putParams(call('PUT', '/api/v1/agenda/params', ctx.token, { body: b, ifMatch: ifm }))
  test('GET devolve close, due e rev', async () => {
    expect(await j(await getParams(call('GET', '/x', ctx.token)))).toEqual({ close: 15, due: 31, rev: 1 })
  })
  test('PUT limita a 1–31 (45 vira 31, 0 vira 1) e exige If-Match', async () => {
    expect((await put({ due: 45 })).status).toBe(428)
    expect(await j(await put({ due: 45 }, 1))).toEqual({ close: 15, due: 31, rev: 2 })
    expect((await j(await put({ close: 0 }, 2))).close).toBe(1)
    expect((await put({ due: 5 }, 1)).status).toBe(409)
  })
})

describe('itens', () => {
  const body = (o: object) => ({ body: o })
  test('POST cria com os padrões do app antigo', async () => {
    const r = await createItem(call('POST', '/x', ctx.token, body({})))
    expect(r.status).toBe(201)
    const it = await j(r)
    expect(it).toMatchObject({ n: 'Novo item', t: 'P', pe: 'Casa', v: 0, day: null, rule: 'next', fr: 'm', s: '2026-01', rev: 1 })
    expect(it.id.startsWith('g')).toBe(true)
  })
  test('palavra-chave inválida (regex quebrada) dá 400; nome com parêntese solto é aceito e não derruba o resumo nem a agenda', async () => {
    const it = (await j(await listItems(call('GET', '/x', ctx.token)))).items[0]
    const patch = (b: object, rev: number) => patchItem(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), params({ id: it.id }))
    for (const kw of ['*x', 'C++', '[', '(a']) expect((await patch({ kw }, it.rev)).status, kw).toBe(400)
    const r = await patch({ n: 'Plano (saúde' }, it.rev)
    expect(r.status).toBe(200)
    expect((await OCC('?from=2026-01&to=2026-12')).status).toBe(200)
    const sum = await (await import('@/app/api/v1/summary/route')).GET(call('GET', '/api/v1/summary?year=2026&month=3', ctx.token))
    expect(sum.status).toBe(200)
  })
  test('PATCH: trocar o tipo ajusta a regra; periodicidade p sem np vira 2; day é limitado a 1–31', async () => {
    const it = await j(await createItem(call('POST', '/x', ctx.token, body({}))))
    const patch = (b: object, rev: number) => patchItem(call('PATCH', '/x', ctx.token, { body: b, ifMatch: rev }), params({ id: it.id }))
    expect((await j(await patch({ t: 'R' }, 1))).rule).toBe('prev')
    expect((await j(await patch({ fr: 'p' }, 2))).np).toBe(2)
    expect((await j(await patch({ day: 45 }, 3))).day).toBe(31)
    expect((await patch({ v: -5 }, 4)).status).toBe(400)
    expect((await patch({ v: 4000 }, 4)).status).toBe(200)
  })
  test('PATCH sem If-Match 428; DELETE com If-Match 204 e depois 404', async () => {
    const it = await j(await createItem(call('POST', '/x', ctx.token, body({}))))
    expect((await patchItem(call('PATCH', '/x', ctx.token, { body: { n: 'x' } }), params({ id: it.id }))).status).toBe(428)
    expect((await delItem(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ id: it.id }))).status).toBe(204)
    expect((await getItem(call('GET', '/x', ctx.token), params({ id: it.id }))).status).toBe(404)
  })
  test('GET lista os itens do fixture na ordem', async () => {
    const r = await j(await listItems(call('GET', '/x', ctx.token)))
    expect(r.items.map((i: any) => i.id)).toEqual(['g1', 'g2', 'g3', 'g4', 'g5'])
  })
})

describe('feriados', () => {
  const addItem = async () => j(await createItem(call('POST', '/x', ctx.token, { body: { n: 'Dia 25', day: 25, rule: 'next', fr: 'u', s: '2026-12' } })))
  const efOf = async (id: string) => (await j(await OCC('?from=2026-12&to=2026-12'))).items.find((o: any) => o.key === `${id}|2026-12`).ef
  test('GET do ano traz os nacionais com a marca de desligado e os extras', async () => {
    const r = await j(await listHol(call('GET', '/api/v1/agenda/holidays?year=2026', ctx.token)))
    expect(r.holidays.find((h: any) => h.d === '2026-12-25')).toMatchObject({ n: 'Natal', off: false })
    expect(r.extra).toEqual([expect.objectContaining({ d: '2026-06-12', n: 'Feriado extra', rev: 1 })])
  })
  test('desligar o Natal faz o vencimento do dia 25 ficar no dia 25; religar volta para 28', async () => {
    const it = await addItem()
    expect(await efOf(it.id)).toBe('2026-12-28')
    await holSwitch(call('POST', '/x', ctx.token), params({ date: '2026-12-25', state: 'disable' }))
    expect(await efOf(it.id)).toBe('2026-12-25')
    await holSwitch(call('POST', '/x', ctx.token), params({ date: '2026-12-25', state: 'enable' }))
    expect(await efOf(it.id)).toBe('2026-12-28')
  })
  test('feriado extra empurra o vencimento; repetir a mesma data dá 409; excluir exige If-Match', async () => {
    const it = await addItem()
    const add = () => addExtra(call('POST', '/x', ctx.token, { body: { d: '2026-12-28', n: 'Ponte' } }))
    expect((await add()).status).toBe(201)
    expect(await efOf(it.id)).toBe('2026-12-29')
    expect((await add()).status).toBe(409)
    expect((await delExtra(call('DELETE', '/x', ctx.token), params({ date: '2026-12-28' }))).status).toBe(428)
    expect((await delExtra(call('DELETE', '/x', ctx.token, { ifMatch: 1 }), params({ date: '2026-12-28' }))).status).toBe(204)
    expect(await efOf(it.id)).toBe('2026-12-28')
  })
  test('extra sem data ou sem nome dá 400; estado inválido dá 400', async () => {
    expect((await addExtra(call('POST', '/x', ctx.token, { body: { d: '2026-12-28' } }))).status).toBe(400)
    expect((await holSwitch(call('POST', '/x', ctx.token), params({ date: '2026-12-25', state: 'talvez' }))).status).toBe(400)
  })
})

describe('calendário .ics', () => {
  test('só ocorrências pendentes ou atrasadas, com os campos do app antigo', async () => {
    const r = await ics(call('GET', '/api/v1/agenda/calendar.ics', ctx.token))
    expect(r.headers.get('content-type')).toContain('text/calendar')
    const t = await r.text()
    const expected = Object.values(g.occurrences).flat().filter((o) => o.status === 'pend' || o.status === 'late').length
    expect(t.match(/BEGIN:VEVENT/g)).toHaveLength(expected)
    expect(t).toContain('PRODID:-//Meu Financeiro//PT-BR')
    expect(t).toMatch(/SUMMARY:Receber - Salário .*R\$ 5\.000,10/)
    expect(t).toContain('DESCRIPTION:Data nominal 05/12/2026')
    expect(t).not.toMatch(/g2\|2026-02|g22026-02@/)
  })
  test('sem token 401', async () => {
    expect((await ics(call('GET', '/x', null))).status).toBe(401)
  })
})
