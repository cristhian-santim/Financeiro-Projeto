import { describe, expect, test } from 'vitest'
import { POST as createTx } from '@/app/api/v1/transactions/route'
import { GET as listTx } from '@/app/api/v1/transactions/route'
import { POST as batch } from '@/app/api/v1/transactions/batch/route'
import { POST as login } from '@/app/api/session/route'
import { useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const HOST = 'http://192.168.15.3:3100'
const body = { d: '2026-12-01', s: 'Teste', t: 'D', c: 'Mercado', v: 1000, pe: 'Casa', fp: '' }
const req = (method: string, headers: Record<string, string>, payload: unknown | null = body, url = '/api/v1/transactions') =>
  new Request(HOST + url, { method, headers: { host: '192.168.15.3:3100', ...headers }, body: payload === null ? undefined : JSON.stringify(payload) })
const cookie = () => ({ cookie: `fin_session=${encodeURIComponent(ctx.token)}` })
const count = () => (ctx.db.$client.prepare("select count(*) c from transactions where s = 'Teste'").get() as { c: number }).c

describe('escrita com cookie só vale vinda da própria interface (CSRF)', () => {
  test('página de outra porta do mesmo IP (Origin diferente): 403 e nada é gravado', async () => {
    const r = await createTx(req('POST', { ...cookie(), origin: 'http://192.168.15.3:8080', 'content-type': 'text/plain' }))
    expect(r.status).toBe(403)
    expect(count()).toBe(0)
  })
  test('o batch com text/plain de outra origem também é recusado', async () => {
    const r = await batch(req('POST', { ...cookie(), origin: 'http://localhost:5173', 'content-type': 'text/plain' }, { ids: ['t1'], action: 'delete' }, '/api/v1/transactions/batch'))
    expect(r.status).toBe(403)
    expect((ctx.db.$client.prepare("select count(*) c from transactions where id = 't1'").get() as any).c).toBe(1)
  })
  test('Sec-Fetch-Site cross-site ou same-site (outra porta) é recusado', async () => {
    for (const site of ['cross-site', 'same-site']) {
      expect((await createTx(req('POST', { ...cookie(), 'sec-fetch-site': site, 'content-type': 'application/json' }))).status).toBe(403)
    }
    expect(count()).toBe(0)
  })
  test('a própria interface (Origin igual ao Host, Sec-Fetch-Site same-origin) grava normalmente', async () => {
    const r = await createTx(req('POST', { ...cookie(), origin: HOST, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }))
    expect(r.status).toBe(201)
    expect(count()).toBe(1)
  })
  test('cliente sem navegador (sem Origin) com cookie continua funcionando', async () => {
    expect((await createTx(req('POST', { ...cookie(), 'content-type': 'application/json' }))).status).toBe(201)
  })
  test('token Bearer não depende de origem: apps e planilhas gravam de qualquer lugar', async () => {
    const r = await createTx(req('POST', { authorization: `Bearer ${ctx.token}`, origin: 'http://outro.site', 'content-type': 'application/json' }))
    expect(r.status).toBe(201)
  })
  test('leitura com cookie não é bloqueada por origem (só escrita)', async () => {
    const r = await listTx(req('GET', { ...cookie(), origin: 'http://192.168.15.3:8080' }, null))
    expect(r.status).toBe(200)
  })
  test('o login (troca do token por cookie) também recusa origem de fora', async () => {
    const r = await login(req('POST', { origin: 'http://192.168.15.3:8080', 'content-type': 'text/plain' }, { token: ctx.token }, '/api/session'))
    expect(r.status).toBe(403)
    expect(r.headers.get('set-cookie')).toBeNull()
  })
  test('cookie malformado dá 401, não 500', async () => {
    const r = await listTx(req('GET', { cookie: 'fin_session=%E0' }, null))
    expect(r.status).toBe(401)
  })
})
