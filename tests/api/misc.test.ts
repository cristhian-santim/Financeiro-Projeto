import { describe, test, expect } from 'vitest'
import { GET as listBudgets } from '@/app/api/v1/budgets/route'
import { PUT as putBudget, DELETE as delBudget } from '@/app/api/v1/budgets/[ym]/[category]/route'
import { GET as listDevs, POST as addDev } from '@/app/api/v1/devs/route'
import { PATCH as patchDev, DELETE as delDev } from '@/app/api/v1/devs/[id]/route'
import { POST as renameDev } from '@/app/api/v1/devs/rename/route'
import { GET as getSetting, PUT as putSetting } from '@/app/api/v1/settings/[key]/route'
import { GET as summary } from '@/app/api/v1/summary/route'
import { loadGolden } from '../helpers/golden'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const { g } = loadGolden()
const row = (sql: string, ...a: any[]) => ctx.db.$client.prepare(sql).get(...a) as any

describe('orçamento', () => {
  const put = (ym: string, c: string, b: unknown, rev?: number) => putBudget(call('PUT', '/x', ctx.token, { body: b, ifMatch: rev }), params({ ym, category: encodeURIComponent(c) }))
  test('GET lista tudo ou só o mês', async () => {
    expect((await j(await listBudgets(call('GET', '/api/v1/budgets', ctx.token)))).items).toHaveLength(2)
    expect((await j(await listBudgets(call('GET', '/api/v1/budgets?ym=2026-02', ctx.token)))).items).toEqual([])
    expect((await listBudgets(call('GET', '/api/v1/budgets?ym=26', ctx.token))).status).toBe(400)
  })
  test('PUT em linha que existe usa a rev; em linha nova usa 0; em centavos inteiros e >= 0', async () => {
    expect((await put('2026-01', 'Moradia', { value: 160000 })).status).toBe(428)
    expect((await put('2026-01', 'Moradia', { value: 160000 }, 4)).status).toBe(409)
    expect((await put('2026-01', 'Moradia', { value: -1 }, 1)).status).toBe(400)
    expect((await put('2026-01', 'Moradia', { value: 10.5 }, 1)).status).toBe(400)
    const ok = await put('2026-01', 'Moradia', { value: 160000 }, 1)
    expect(ok.status).toBe(200)
    expect(await j(ok)).toMatchObject({ ym: '2026-01', category: 'Moradia', v: 160000, rev: 2 })
    expect((await put('2026-03', 'Comida Ã', { value: 5000 }, 0)).status).toBe(200)
    expect(row("select v from budgets where ym = '2026-03' and category = 'Comida Ã'").v).toBe(5000)
  })
  test('DELETE remove (If-Match) e depois 404', async () => {
    const d = (rev?: number) => delBudget(call('DELETE', '/x', ctx.token, { ifMatch: rev }), params({ ym: '2026-01', category: 'Moradia' }))
    expect((await d()).status).toBe(428)
    expect((await d(1)).status).toBe(204)
    expect((await d(1)).status).toBe(404)
  })
})

describe('devoluções (devs)', () => {
  test('GET lista com rev; POST valida pessoa, tipo e valor > 0', async () => {
    expect((await j(await listDevs(call('GET', '/x', ctx.token)))).items.map((d: any) => d.id)).toEqual(['d1', 'd2'])
    const mk = (b: object) => addDev(call('POST', '/x', ctx.token, { body: b }))
    expect((await mk({ w: '', t: 'e', v: 100 })).status).toBe(400)
    expect((await mk({ w: 'Ana', t: 'x', v: 100 })).status).toBe(400)
    expect((await mk({ w: 'Ana', t: 'e', v: 0 })).status).toBe(400)
    const ok = await mk({ w: ' Ana ', t: 'e', v: 5000, d: '2026-05-01', s: 'Almoço' })
    expect(ok.status).toBe(201)
    expect(await j(ok)).toMatchObject({ w: 'Ana', t: 'e', v: 5000, rev: 1 })
  })
  test('PATCH aceita valor 0, exige If-Match; DELETE 204 depois 404', async () => {
    expect((await patchDev(call('PATCH', '/x', ctx.token, { body: { v: 0 }, ifMatch: 1 }), params({ id: 'd1' }))).status).toBe(200)
    expect((await patchDev(call('PATCH', '/x', ctx.token, { body: { v: -1 }, ifMatch: 2 }), params({ id: 'd1' }))).status).toBe(400)
    expect((await patchDev(call('PATCH', '/x', ctx.token, { body: { s: 'x' } }), params({ id: 'd1' }))).status).toBe(428)
    expect((await delDev(call('DELETE', '/x', ctx.token, { ifMatch: 2 }), params({ id: 'd1' }))).status).toBe(204)
    expect((await delDev(call('DELETE', '/x', ctx.token, { ifMatch: 2 }), params({ id: 'd1' }))).status).toBe(404)
  })
  test('renomear a pessoa atualiza todos os registros dela', async () => {
    const r = await renameDev(call('POST', '/x', ctx.token, { body: { from: 'Bulhões', to: 'Bulhões Jr' } }))
    expect((await j(r)).updated).toBe(2)
    expect(row("select count(*) c from devs where w = 'Bulhões Jr'").c).toBe(2)
    expect((await renameDev(call('POST', '/x', ctx.token, { body: { from: 'Bulhões Jr', to: '  ' } }))).status).toBe(400)
  })
})

describe('configurações', () => {
  const put = (key: string, b: unknown, rev?: number) => putSetting(call('PUT', '/x', ctx.token, { body: b, ifMatch: rev }), params({ key }))
  const get = (key: string) => getSetting(call('GET', '/x', ctx.token), params({ key }))
  test('cfg vem mesclado com os padrões do app antigo', async () => {
    const r = await j(await get('cfg'))
    expect(r.value).toMatchObject({ theme: 'auto', acc: '#0d7f5f', side: 'dark', dens: 'normal', fs: 'normal', home: 'home', wk0: 1, inc: false, accDef: false, bkd: 7, priv: false })
    expect(r.rev).toBe(1)
  })
  test('PUT cfg mescla com os padrões (valor parcial não perde as outras chaves)', async () => {
    const r = await put('cfg', { value: { theme: 'dark' } }, 1)
    expect(r.status).toBe(200)
    expect((await j(r)).value).toMatchObject({ theme: 'dark', acc: '#0d7f5f', bkd: 7 })
    expect((await j(await get('cfg'))).value.theme).toBe('dark')
  })
  test('chave desconhecida 404; sem If-Match 428; rev velha 409; open exige centavos inteiros', async () => {
    expect((await get('loan.rate')).status).toBe(404)
    expect((await put('cfg', { value: {} })).status).toBe(428)
    expect((await put('cfg', { value: {} }, 9)).status).toBe(409)
    expect((await put('open', { value: { 2026: 10.5 } }, 1)).status).toBe(400)
    expect((await put('open', { value: { 2026: 1000 } }, 1)).status).toBe(200)
    expect((await put('meta', { value: 'texto' }, 1)).status).toBe(400)
  })
  test('sem token 401', async () => {
    expect((await getSetting(call('GET', '/x', null), params({ key: 'cfg' }))).status).toBe(401)
  })
})

describe('resumo', () => {
  const S = async (qs: string) => j(await summary(call('GET', `/api/v1/summary${qs}`, ctx.token)))
  const asRecord = (r: any) => {
    const o: Record<string, number> = {}
    for (const t of ['D', 'R']) for (const [n, v] of r.byCategory[t]) o[`${t}|${n}`] = v
    return o
  }
  test('totais e por categoria igualam o golden em todos os períodos (bruto e líquido)', async () => {
    for (const [net, T, B] of [[0, g.totals, g.byCategory], [1, g.totalsNet, g.byCategoryNet]] as const) {
      for (const k of Object.keys(T)) {
        const qs = k.length === 4 ? `?year=${k}&net=${net}` : `?year=${k.slice(0, 4)}&month=${+k.slice(5)}&net=${net}`
        const r = await S(qs)
        expect(r.totals, k).toEqual(T[k])
        expect(asRecord(r), k).toEqual(B[k])
      }
    }
  })
  test('monthly tem 12 posições e saldos igualam o golden do ano', async () => {
    const r = await S('?year=2026')
    expect(r.monthly.D).toHaveLength(12)
    expect(r.balances).toEqual(g.balances['2026'])
  })
  test('filtro por pessoa soma só a pessoa (Casa é o padrão de quem não tem pe)', async () => {
    const v = await S('?year=2026&person=Vitória')
    expect(v.totals.R).toBe(12 * 500010)
    expect(v.totals.D).toBe(0)
  })
  test('payStat do mês pedido (ou do mês atual no modo ano) igual ao golden; prev = totais do mês anterior', async () => {
    const r = await S('?year=2026&month=3')
    expect(r.payStat).toEqual(g.payStat['2026-03'])
    expect(r.prev).toEqual(g.totals['2026-02'])
    expect((await S('?year=2026')).payStat).toEqual(g.payStat['2026-12']) // hoje = 2026-12-14
    expect((await S('?year=2026')).prev).toBeNull()
    expect((await S('?year=2026&month=1')).prev).toEqual(g.totals['2025-12'])
  })
  test('matriz categoria × mês fecha com os totais mensais e por categoria', async () => {
    const r = await S('?year=2026')
    for (const t of ['D', 'R'] as const) {
      for (let m = 0; m < 12; m++) expect(Object.values(r.matrix[t] as Record<string, number[]>).reduce((s, v) => s + v[m], 0)).toBe(r.monthly[t][m])
      for (const [n, v] of r.byCategory[t] as [string, number][]) expect((r.matrix[t][n] as number[]).reduce((a, b) => a + b, 0)).toBe(v)
    }
  })
  test('parâmetros inválidos 400; sem token 401', async () => {
    expect((await summary(call('GET', '/api/v1/summary?year=abc', ctx.token))).status).toBe(400)
    expect((await summary(call('GET', '/api/v1/summary?year=2026&month=13', ctx.token))).status).toBe(400)
    expect((await summary(call('GET', '/api/v1/summary?year=2026', null))).status).toBe(401)
  })
})
