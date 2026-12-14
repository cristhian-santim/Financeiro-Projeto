import { describe, test, expect } from 'vitest'
import { POST, DELETE } from '@/app/api/session/route'
import { authenticate, revokeToken, SESSION_COOKIE } from '@/server/auth'
import { call, useFixtureDb } from '../helpers/api'

const ctx = useFixtureDb()
const login = (token: unknown) => POST(call('POST', '/api/session', null, { body: { token } }))
const cookieOf = (r: Response) => r.headers.get('set-cookie') ?? ''

describe('POST /api/session', () => {
  test('token inválido: 401 e nenhum cookie', async () => {
    const r = await login('fin_errado')
    expect(r.status).toBe(401)
    expect(cookieOf(r)).toBe('')
  })
  test.each([[undefined], [''], [42], [null]])('token ausente ou não-texto (%s): 401 e nenhum cookie', async (t) => {
    const r = await login(t)
    expect(r.status).toBe(401)
    expect(cookieOf(r)).toBe('')
  })
  test('corpo que não é JSON: 400', async () => {
    const r = await POST(new Request('http://localhost:3100/api/session', { method: 'POST', body: 'x', headers: { 'content-type': 'application/json' } }))
    expect(r.status).toBe(400)
  })
  test('token válido: cookie httpOnly, SameSite=Lax, Path=/, e o cookie autentica', async () => {
    const r = await login(ctx.token)
    expect(r.status).toBe(200)
    const c = cookieOf(r)
    expect(c).toContain(`${SESSION_COOKIE}=${ctx.token}`)
    expect(c).toMatch(/HttpOnly/i)
    expect(c).toMatch(/SameSite=Lax/i)
    expect(c).toMatch(/Path=\//)
    expect(c).not.toMatch(/Secure/i) // HTTP simples na LAN
    const cookie = c.split(';')[0]
    expect(authenticate(new Request('http://localhost:3100/api/v1/transactions', { headers: { cookie } }))).toEqual({ app: 'planilha', via: 'cookie' })
  })
  test('token revogado depois do login: o cookie deixa de valer na hora', async () => {
    const cookie = cookieOf(await login(ctx.token)).split(';')[0]
    revokeToken(ctx.db, 'planilha')
    expect(authenticate(new Request('http://localhost:3100/x', { headers: { cookie } }))).toBeNull()
  })
  test('login com token já revogado: 401', async () => {
    revokeToken(ctx.db, 'planilha')
    expect((await login(ctx.token)).status).toBe(401)
  })
  test('a resposta nunca devolve o token no corpo', async () => {
    expect(JSON.stringify(await (await login(ctx.token)).json())).not.toContain(ctx.token)
  })
})

describe('DELETE /api/session', () => {
  test('sair apaga o cookie (Max-Age=0)', async () => {
    const r = await DELETE()
    expect(r.status).toBe(204)
    expect(cookieOf(r)).toMatch(new RegExp(`${SESSION_COOKIE}=;`))
    expect(cookieOf(r)).toMatch(/Max-Age=0/i)
  })
})
