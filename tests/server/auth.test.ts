import { test, expect } from 'vitest'
import { createTestDb } from '@/server/db'
import { authenticate, createToken, revokeToken } from '@/server/auth'

const req = (headers: Record<string, string> = {}) => new Request('http://x/api/v1/transactions', { headers })

test('sem cabeçalho não autentica', () => {
  expect(authenticate(req(), createTestDb())).toBeNull()
})
test('token válido autentica e devolve o nome do app', () => {
  const db = createTestDb()
  const token = createToken(db, 'planilha')
  expect(token.startsWith('fin_')).toBe(true)
  expect(authenticate(req({ authorization: `Bearer ${token}` }), db)).toEqual({ app: 'planilha', via: 'bearer' })
})
test('token errado ou esquema diferente de Bearer não autentica', () => {
  const db = createTestDb()
  const token = createToken(db, 'a')
  expect(authenticate(req({ authorization: 'Bearer fin_errado' }), db)).toBeNull()
  expect(authenticate(req({ authorization: `Basic ${token}` }), db)).toBeNull()
})
test('token revogado deixa de valer imediatamente', () => {
  const db = createTestDb()
  const token = createToken(db, 'a')
  const r = req({ authorization: `Bearer ${token}` })
  expect(authenticate(r, db)).not.toBeNull()
  revokeToken(db, 'a')
  expect(authenticate(r, db)).toBeNull()
})
test('revogar um token não afeta os outros', () => {
  const db = createTestDb()
  const a = createToken(db, 'a'), b = createToken(db, 'b')
  revokeToken(db, 'a')
  expect(authenticate(req({ authorization: `Bearer ${b}` }), db)).toEqual({ app: 'b', via: 'bearer' })
  expect(authenticate(req({ authorization: `Bearer ${a}` }), db)).toBeNull()
})
test('cookie de sessão da interface autentica como "web"', () => {
  const db = createTestDb()
  const token = createToken(db, 'web')
  expect(authenticate(req({ cookie: `outro=1; fin_session=${token}` }), db)).toEqual({ app: 'web', via: 'cookie' })
})
test('o banco guarda só o hash, nunca o token', () => {
  const db = createTestDb()
  const token = createToken(db, 'a')
  const dump = JSON.stringify(db.$client.prepare('select * from api_tokens').all())
  expect(dump).not.toContain(token)
})
test('nome de token repetido é rejeitado; revogar nome inexistente também', () => {
  const db = createTestDb()
  createToken(db, 'a')
  expect(() => createToken(db, 'a')).toThrow()
  expect(() => revokeToken(db, 'nao-existe')).toThrow(/não encontrado/)
})
