import { describe, test, expect } from 'vitest'
import { GET as list, POST as create } from '@/app/api/v1/tokens/route'
import { DELETE as revoke } from '@/app/api/v1/tokens/[name]/route'
import { GET as anyProtected } from '@/app/api/v1/categories/route'
import { call, params, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
// criar e revogar tokens é coisa da sessão da interface (cookie), não de um token de app
const asCookie = (req: Request, token: string | null) => {
  const h = new Headers(req.headers)
  h.delete('authorization')
  if (token) h.set('cookie', `fin_session=${encodeURIComponent(token)}`)
  return new Request(req, { headers: h })
}
const mk = (name: unknown) => create(asCookie(call('POST', '/x', null, { body: { name } }), ctx.token))
const rm = (name: string, token: string | null = ctx.token) => revoke(asCookie(call('DELETE', '/x', null), token), params({ name: encodeURIComponent(name) }))

describe('tokens', () => {
  test('exigem autenticação', async () => {
    expect((await list(call('GET', '/x', null))).status).toBe(401)
    expect((await create(call('POST', '/x', null, { body: { name: 'a' } }))).status).toBe(401)
    expect((await rm('planilha', null)).status).toBe(401)
  })
  test('um token de app NÃO cria nem revoga tokens (só a sessão da interface): 403', async () => {
    expect((await create(call('POST', '/x', ctx.token, { body: { name: 'backdoor' } }))).status).toBe(403)
    expect((await revoke(call('DELETE', '/x', ctx.token), params({ name: 'planilha' }))).status).toBe(403)
    const l = await j(await list(call('GET', '/x', ctx.token)))
    expect(l.items.some((t: any) => t.name === 'backdoor')).toBe(false)
    expect((await anyProtected(call('GET', '/x', ctx.token))).status).toBe(200) // o token continua valendo
  })
  test('criar devolve o valor uma única vez; a listagem nunca traz valor nem hash', async () => {
    const r = await mk('Atalho do celular')
    expect(r.status).toBe(201)
    const c = await j(r)
    expect(c.name).toBe('Atalho do celular')
    expect(c.token).toMatch(/^fin_[\w-]{20,}$/)
    const l = await j(await list(call('GET', '/x', ctx.token)))
    const row = l.items.find((t: any) => t.name === 'Atalho do celular')
    expect(row).toEqual({ name: 'Atalho do celular', createdAt: expect.any(Number), revokedAt: null })
    expect(JSON.stringify(l)).not.toContain(c.token)
    expect(JSON.stringify(l)).not.toMatch(/hash/i)
  })
  test('o token criado funciona e, depois de revogado, a chamada seguinte dá 401 na hora', async () => {
    const t = (await j(await mk('app-x'))).token
    expect((await anyProtected(call('GET', '/x', t))).status).toBe(200)
    expect((await rm('app-x')).status).toBe(204)
    expect((await anyProtected(call('GET', '/x', t))).status).toBe(401)
    const l = await j(await list(call('GET', '/x', ctx.token)))
    expect(l.items.find((x: any) => x.name === 'app-x').revokedAt).toEqual(expect.any(Number))
  })
  test('nome vazio ou comprido 400; nome repetido (mesmo revogado) 409; revogar inexistente 404 ou já revogado 404', async () => {
    expect((await mk('')).status).toBe(400)
    expect((await mk('   ')).status).toBe(400)
    expect((await mk(42)).status).toBe(400)
    expect((await mk('x'.repeat(61))).status).toBe(400)
    await mk('dup')
    expect((await mk('dup')).status).toBe(409)
    expect((await rm('naoexiste')).status).toBe(404)
    await rm('dup')
    expect((await rm('dup')).status).toBe(404)
    expect((await mk('dup')).status).toBe(409)
  })
  test('gravar a criação e a revogação no log com o app de origem não vaza o token', async () => {
    const t = (await j(await mk('auditado'))).token
    await rm('auditado')
    const logs = ctx.db.$client.prepare('select * from log').all() as any[]
    expect(JSON.stringify(logs)).not.toContain(t)
    expect(logs.some((l) => l.app === 'planilha' && /token/i.test(`${l.n} ${l.a ?? ''}`))).toBe(true)
  })
})
