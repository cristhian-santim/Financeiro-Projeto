import { describe, test, expect, vi, afterEach } from 'vitest'
import { apiFetch, ApiError, ConflictError, UnauthorizedError } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'

const reply = (status: number, body?: unknown) =>
  vi.fn(async (..._a: any[]) => new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
const stub = (f: ReturnType<typeof reply>) => vi.stubGlobal('fetch', f)
afterEach(() => vi.unstubAllGlobals())
const rejected = (p: Promise<unknown>) => p.then(() => { throw new Error('a chamada deveria ter falhado') }, (e: unknown) => e as ApiError)

describe('apiFetch', () => {
  test('GET relativo a /api/v1, sem corpo nem content-type, devolve o JSON', async () => {
    const f = reply(200, { items: [1] })
    stub(f)
    expect(await apiFetch<{ items: number[] }>('/transactions?year=2026')).toEqual({ items: [1] })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/v1/transactions?year=2026')
    expect(init.method ?? 'GET').toBe('GET')
    expect(new Headers(init.headers).has('content-type')).toBe(false)
    expect(init.body).toBeUndefined()
  })
  test('envia If-Match a partir do rev do objeto e o corpo como JSON', async () => {
    const f = reply(200, { id: 'a', rev: 4 })
    stub(f)
    await apiFetch('/transactions/a', { method: 'PATCH', body: { v: 100 }, rev: 3 })
    const [, init] = f.mock.calls[0]
    const h = new Headers(init.headers)
    expect(h.get('if-match')).toBe('"3"')
    expect(h.get('content-type')).toBe('application/json')
    expect(init.body).toBe('{"v":100}')
  })
  test('rev 0 também vira If-Match (linha que ainda não existe)', async () => {
    const f = reply(200, {})
    stub(f)
    await apiFetch('/budgets/2026-01/Moradia', { method: 'PUT', body: { value: 1 }, rev: 0 })
    expect(new Headers(f.mock.calls[0][1].headers).get('if-match')).toBe('"0"')
  })
  test('409 lança ConflictError com a mensagem do servidor', async () => {
    stub(reply(409, { error: { code: 'conflict', message: 'Registro alterado por outro app.' } }))
    const e = await rejected(apiFetch('/transactions/a', { method: 'PATCH', body: {}, rev: 1 }))
    expect(e).toBeInstanceOf(ConflictError)
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(409)
    expect(e.message).toBe('Registro alterado por outro app.')
  })
  test('401 lança UnauthorizedError', async () => {
    stub(reply(401, { error: { code: 'unauthorized', message: 'Token ausente ou inválido.' } }))
    await expect(apiFetch('/transactions')).rejects.toBeInstanceOf(UnauthorizedError)
  })
  test('400 lança ApiError com status e código; 204 devolve undefined', async () => {
    stub(reply(400, { error: { code: 'validation', message: 'Informe o valor.' } }))
    const e = await rejected(apiFetch('/transactions', { method: 'POST', body: {} }))
    expect(e).toMatchObject({ status: 400, code: 'validation', message: 'Informe o valor.' })
    expect(e).not.toBeInstanceOf(ConflictError)
    stub(reply(204))
    expect(await apiFetch('/transactions/a', { method: 'DELETE', rev: 1 })).toBeUndefined()
  })
  test('resposta de erro que não é JSON (proxy, 502) ainda vira ApiError legível', async () => {
    stub(reply(502, '<html>Bad gateway</html>'))
    const e = await rejected(apiFetch('/summary'))
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(502)
    expect(e.message).toMatch(/servidor/i)
  })
  test('falha de rede vira ApiError com status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const e = await rejected(apiFetch('/summary'))
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(0)
  })
  test('repassa o AbortSignal (cancelar consulta obsoleta)', async () => {
    const f = reply(200, {})
    stub(f)
    const ac = new AbortController()
    await apiFetch('/summary', { signal: ac.signal })
    expect(f.mock.calls[0][1].signal).toBe(ac.signal)
  })
})

describe('queryKeys', () => {
  test('uma chave por recurso, com os filtros como último elemento', () => {
    expect(queryKeys.transactions({ year: 2026 })).toEqual(['transactions', { year: 2026 }])
    expect(queryKeys.occurrences({ from: '2026-01', to: '2026-03' })).toEqual(['agenda', 'occurrences', { from: '2026-01', to: '2026-03' }])
    expect(queryKeys.summary({ year: 2026, month: 3, net: false })).toEqual(['summary', { year: 2026, month: 3, net: false }])
    expect(queryKeys.settings('cfg')).toEqual(['settings', 'cfg'])
  })
  test('as chaves-raiz são prefixo das específicas (invalidar "transactions" pega todas)', () => {
    const root = queryKeys.all.transactions
    expect(queryKeys.transactions({ year: 2026 }).slice(0, root.length)).toEqual(root)
    expect(queryKeys.occurrences({ from: 'a', to: 'b' }).slice(0, queryKeys.all.agenda.length)).toEqual(queryKeys.all.agenda)
  })
  test('filtros iguais em outra ordem de propriedades formam a mesma chave no TanStack (hash estável)', async () => {
    const { hashKey } = await import('@tanstack/react-query')
    expect(hashKey(queryKeys.transactions({ a: 1, b: 2 }))).toBe(hashKey(queryKeys.transactions({ b: 2, a: 1 })))
  })
})

describe('apiDownload', () => {
  test('devolve o arquivo e o nome vindo de content-disposition', async () => {
    const f = vi.fn(async (..._a: any[]) => new Response('{"a":1}', { status: 200, headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="backup-financeiro-2026-12-14.json"' } }))
    vi.stubGlobal('fetch', f)
    const { apiDownload } = await import('@/ui/api')
    const r = await apiDownload('/export/backup')
    expect(f.mock.calls[0][0]).toBe('/api/v1/export/backup')
    expect(r.filename).toBe('backup-financeiro-2026-12-14.json')
    expect(await r.blob.text()).toBe('{"a":1}')
  })
  test('erro da API vira ApiError com a mensagem (ex.: 409 sem lançamentos)', async () => {
    vi.stubGlobal('fetch', reply(409, { error: { code: 'empty', message: 'Ainda não há lançamentos para exportar.' } }))
    const { apiDownload } = await import('@/ui/api')
    const e = await rejected(apiDownload('/export/xlsx'))
    expect(e).toBeInstanceOf(ConflictError)
    expect(e.message).toBe('Ainda não há lançamentos para exportar.')
  })
  test('sem content-disposition usa o nome pedido como padrão', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 200 })))
    const { apiDownload } = await import('@/ui/api')
    expect((await apiDownload('/export/x', 'arquivo.bin')).filename).toBe('arquivo.bin')
  })
})
