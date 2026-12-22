import { describe, test, expect } from 'vitest'
import { GET as list, POST as create } from '@/app/api/v1/transactions/route'
import { GET as getOne, PATCH, DELETE } from '@/app/api/v1/transactions/[id]/route'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const L = (qs = '') => list(call('GET', `/api/v1/transactions${qs}`, ctx.token))
const body = async (r: Response) => r.json() as Promise<any>
const novo = { d: '2026-12-01', s: 'Café', t: 'D', c: 'Alimentação', v: 1234 }

describe('autenticação', () => {
  test('sem token a listagem devolve 401', async () => {
    expect((await list(call('GET', '/api/v1/transactions', null))).status).toBe(401)
  })
})

describe('criar', () => {
  test('POST cria, devolve 201, rev 1 e ETag, em centavos', async () => {
    const r = await create(call('POST', '/api/v1/transactions', ctx.token, { body: novo }))
    expect(r.status).toBe(201)
    expect(r.headers.get('etag')).toBe('"1"')
    expect(await body(r)).toMatchObject({ ...novo, rev: 1 })
  })
  test('cada escrita grava log com o app de origem', async () => {
    await create(call('POST', '/api/v1/transactions', ctx.token, { body: novo }))
    expect(ctx.db.$client.prepare("select app from log where n = 'criar lançamento'").all()).toEqual([{ app: 'planilha' }])
  })
  test.each([
    ['valor 0', { ...novo, v: 0 }],
    ['valor decimal (precisa ser centavos inteiros)', { ...novo, v: 12.34 }],
    ['sem data', { ...novo, d: undefined }],
    ['data inválida', { ...novo, d: '01/12/2026' }],
    ['sem categoria', { ...novo, c: '' }],
    ['tipo inválido', { ...novo, t: 'X' }],
    ['campo desconhecido', { ...novo, zz: 1 }],
  ])('rejeita %s com 400', async (_n, b) => {
    const r = await create(call('POST', '/api/v1/transactions', ctx.token, { body: b }))
    expect(r.status).toBe(400)
    expect((await body(r)).error.code).toBe('validation')
  })
})

describe('ler, alterar e excluir', () => {
  test('GET de um id inexistente dá 404', async () => {
    expect((await getOne(call('GET', '/api/v1/transactions/nope', ctx.token), params({ id: 'nope' }))).status).toBe(404)
  })
  test('PATCH sem If-Match dá 428', async () => {
    const r = await PATCH(call('PATCH', '/api/v1/transactions/t1', ctx.token, { body: { s: 'x' } }), params({ id: 't1' }))
    expect(r.status).toBe(428)
  })
  test('PATCH com rev antiga dá 409 e a linha fica inalterada', async () => {
    const antes = await body(await getOne(call('GET', '/api/v1/transactions/t1', ctx.token), params({ id: 't1' })))
    const r = await PATCH(call('PATCH', '/api/v1/transactions/t1', ctx.token, { body: { s: 'x' }, ifMatch: 99 }), params({ id: 't1' }))
    expect(r.status).toBe(409)
    const depois = await body(await getOne(call('GET', '/api/v1/transactions/t1', ctx.token), params({ id: 't1' })))
    expect(depois).toEqual(antes)
  })
  test('dois PATCH seguidos com a mesma rev: o segundo recebe 409', async () => {
    const p = (b: object, rev: number) => PATCH(call('PATCH', '/api/v1/transactions/t1', ctx.token, { body: b, ifMatch: rev }), params({ id: 't1' }))
    const a = await p({ s: 'A' }, 1)
    expect(a.status).toBe(200)
    expect(a.headers.get('etag')).toBe('"2"')
    expect((await p({ s: 'B' }, 1)).status).toBe(409)
    expect((await p({ s: 'B' }, 2)).status).toBe(200)
  })
  test('PATCH valida (v = 0 dá 400) e null limpa o campo', async () => {
    const p = (b: object, rev: number) => PATCH(call('PATCH', '/api/v1/transactions/t1', ctx.token, { body: b, ifMatch: rev }), params({ id: 't1' }))
    expect((await p({ v: 0 }, 1)).status).toBe(400)
    await p({ nt: 'obs' }, 1)
    const r = await body(await p({ nt: null }, 2))
    expect(r.nt).toBeUndefined()
  })
  test('DELETE exige If-Match; com ele devolve 204 e o lançamento some', async () => {
    expect((await DELETE(call('DELETE', '/api/v1/transactions/t1', ctx.token), params({ id: 't1' }))).status).toBe(428)
    expect((await DELETE(call('DELETE', '/api/v1/transactions/t1', ctx.token, { ifMatch: 1 }), params({ id: 't1' }))).status).toBe(204)
    expect((await getOne(call('GET', '/api/v1/transactions/t1', ctx.token), params({ id: 't1' }))).status).toBe(404)
  })
  test('excluir lançamento ligado à agenda limpa o status da ocorrência e mantém o valor sobrescrito', async () => {
    ctx.db.$client.prepare("update transactions set ag = 'g1|2026-03' where id = 't7'").run()
    ctx.db.$client.prepare("update agenda_occurrences set s = 'paid', d = '2026-03-05', tx = 't7' where key = 'g1|2026-03'").run()
    const rev = (ctx.db.$client.prepare("select rev from transactions where id = 't7'").get() as any).rev
    expect((await DELETE(call('DELETE', '/api/v1/transactions/t7', ctx.token, { ifMatch: rev }), params({ id: 't7' }))).status).toBe(204)
    expect(ctx.db.$client.prepare("select s, tx, value_override from agenda_occurrences where key = 'g1|2026-03'").get()).toEqual({ s: null, tx: null, value_override: 510055 })
  })
})

describe('exclusão e agenda', () => {
  test('sem valor sobrescrito, a linha da ocorrência é removida junto com o status', async () => {
    ctx.db.$client.prepare("update transactions set ag = 'g2|2026-01' where id = 't8'").run()
    ctx.db.$client.prepare("insert into agenda_occurrences (key, s, d, rev, created_at, updated_at) values ('g2|2026-01','paid','2026-01-31',1,1,1)").run()
    const rev = (ctx.db.$client.prepare("select rev from transactions where id = 't8'").get() as any).rev
    await DELETE(call('DELETE', '/api/v1/transactions/t8', ctx.token, { ifMatch: rev }), params({ id: 't8' }))
    expect(ctx.db.$client.prepare("select count(*) c from agenda_occurrences where key = 'g2|2026-01'").get()).toEqual({ c: 0 })
  })
})

describe('listar e filtrar', () => {
  test('por padrão não lista lançamentos ocultos (detalhe)', async () => {
    const r = await body(await L('?limit=500'))
    expect(r.items).toHaveLength(45)
    expect(r.items.some((t: any) => t.h)).toBe(false)
    expect((await body(await L('?limit=500&hidden=1'))).items).toHaveLength(46)
  })
  test('q busca em descrição, categoria, pessoa e nota, sem diferenciar maiúsculas', async () => {
    expect((await body(await L('?q=MERCADO&limit=500'))).items).toHaveLength(12)
    expect((await body(await L('?q=vitória&limit=500'))).items).toHaveLength(12)
    expect((await body(await L('?q=moradia&limit=500'))).items).toHaveLength(3)
  })
  test('q ignora acentos nos dois sentidos e junta palavras (todas precisam aparecer)', async () => {
    expect((await body(await L('?q=vitoria&limit=500'))).items).toHaveLength(12)
    const all = (await body(await L('?limit=500'))).items as any[]
    const t = all.find((x) => /[^\x00-\x7f]/.test(x.pe ?? '') && x.s)!
    const strip = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const r = (await body(await L(`?q=${encodeURIComponent(strip(t.pe).toUpperCase() + ' ' + strip(t.s.split(' ')[0]))}&limit=500`))).items as any[]
    expect(r.some((x) => x.id === t.id)).toBe(true)
    expect((await body(await L('?q=mercado%20moradia&limit=500'))).items).toHaveLength(0)
  })
  test('q busca por valor: 728,35 · 728.35 · R$ 728,35 · 2.844,91 (valor guardado em centavos)', async () => {
    const all = (await body(await L('?limit=500'))).items as any[]
    const t = all.find((x) => x.v % 100 !== 0 && x.v > 100000)!
    const reais = Math.floor(t.v / 100), cents = String(t.v % 100).padStart(2, '0')
    const milhar = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    for (const q of [`${reais},${cents}`, `${reais}.${cents}`, `R$%20${reais},${cents}`, `${milhar},${cents}`]) {
      const r = (await body(await L(`?q=${encodeURIComponent(decodeURIComponent(q))}&limit=500`))).items as any[]
      expect(r.some((x) => x.id === t.id), q).toBe(true)
    }
    // valor + palavra
    const r = (await body(await L(`?q=${reais},${cents}%20${encodeURIComponent(t.s.slice(0, 3))}&limit=500`))).items as any[]
    expect(r.some((x) => x.id === t.id)).toBe(true)
  })
  test('q com % e _ é tratado como texto', async () => {
    expect((await body(await L('?q=%25'))).items).toHaveLength(0)
  })
  test('filtros de período, tipo, categoria e pessoa', async () => {
    expect((await body(await L('?from=2026-03-01&to=2026-03-31&limit=500'))).items.every((t: any) => t.d.startsWith('2026-03'))).toBe(true)
    expect((await body(await L('?type=R&limit=500'))).items.every((t: any) => t.t === 'R')).toBe(true)
    expect((await body(await L('?category=Internet&limit=500'))).items).toHaveLength(12)
    expect((await body(await L('?person=Vitória&limit=500'))).items).toHaveLength(12)
    expect((await body(await L('?person=Casa&limit=500'))).items.length).toBeGreaterThan(20)
  })
  test('filtro de status: atrasado vs pendente futuro vs aberto', async () => {
    expect((await body(await L('?status=late'))).items.map((t: any) => t.s)).toEqual(['Aluguel'])
    expect((await body(await L('?status=pend'))).items.map((t: any) => t.s)).toEqual(['Seguro'])
    expect((await body(await L('?status=open&limit=500'))).items).toHaveLength(3)
    expect((await body(await L('?status=cancel'))).items).toHaveLength(1)
  })
  test('paginação por cursor: ordena por data desc, sem repetir, termina com cursor nulo', async () => {
    const seen: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const r: any = await body(await L(`?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`))
      expect(r.items.length).toBeLessThanOrEqual(10)
      seen.push(...r.items.map((t: any) => t.id))
      cursor = r.nextCursor
      pages++
    } while (cursor && pages < 20)
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen).toHaveLength(45)
    const all = await body(await L('?limit=500'))
    const dates = all.items.map((t: any) => t.d)
    expect([...dates].sort().reverse()).toEqual(dates)
  })
  test('limit inválido ou acima do máximo é limitado a 500', async () => {
    expect((await L('?limit=0')).status).toBe(400)
    expect((await body(await L('?limit=9999'))).items.length).toBeLessThanOrEqual(500)
  })
})
