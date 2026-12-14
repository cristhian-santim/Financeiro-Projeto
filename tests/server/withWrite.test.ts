import { test, expect } from 'vitest'
import { createTestDb } from '@/server/db'
import { withWrite } from '@/server/repo/withWrite'
import { ifMatch, HttpError, json, errorResponse } from '@/server/http'
import { transactions } from '@/server/db/schema'

const row = (id: string) => ({ id, d: '2026-01-01', s: '', t: 'D', c: 'X', v: 100, createdAt: 1, updatedAt: 1 })

test('withWrite grava a escrita e uma entrada de log com o app de origem', () => {
  const db = createTestDb()
  withWrite(db, { app: 'planilha', action: 'criar lançamento', a: 't1' }, (tx) => {
    tx.insert(transactions).values(row('t1')).run()
  })
  expect(db.select().from(transactions).all()).toHaveLength(1)
  expect(db.$client.prepare('select n, a, app from log').all()).toEqual([{ n: 'criar lançamento', a: 't1', app: 'planilha' }])
})
test('se a função lança depois de inserir, nada persiste (nem log)', () => {
  const db = createTestDb()
  expect(() =>
    withWrite(db, { app: 'x', action: 'falha' }, (tx) => {
      tx.insert(transactions).values(row('t1')).run()
      throw new Error('boom')
    }),
  ).toThrow('boom')
  expect(db.select().from(transactions).all()).toHaveLength(0)
  expect(db.$client.prepare('select count(*) c from log').get()).toEqual({ c: 0 })
})
test('withWrite devolve o valor da função', () => {
  expect(withWrite(createTestDb(), { app: 'x', action: 'a' }, () => 42)).toBe(42)
})
test('ifMatch sem cabeçalho dá 428', () => {
  expect(() => ifMatch(new Request('http://x', { method: 'PATCH' }), 3)).toThrowError(expect.objectContaining({ status: 428 }))
})
test('ifMatch com rev antiga dá 409 e com a rev certa passa (aspas opcionais)', () => {
  const mk = (v: string) => new Request('http://x', { method: 'PATCH', headers: { 'if-match': v } })
  expect(() => ifMatch(mk('"2"'), 3)).toThrowError(expect.objectContaining({ status: 409 }))
  expect(() => ifMatch(mk('"3"'), 3)).not.toThrow()
  expect(() => ifMatch(mk('3'), 3)).not.toThrow()
})
test('json devolve ETag a partir de rev e errorResponse usa o formato {error:{code,message}}', async () => {
  expect(json({ a: 1 }, { rev: 5 }).headers.get('etag')).toBe('"5"')
  const r = errorResponse(new HttpError(409, 'conflict', 'mudou'))
  expect(r.status).toBe(409)
  expect(await r.json()).toEqual({ error: { code: 'conflict', message: 'mudou' } })
})
test('errorResponse trata erro inesperado como 500 sem vazar a mensagem', async () => {
  const r = errorResponse(new Error('segredo interno'))
  expect(r.status).toBe(500)
  expect(JSON.stringify(await r.json())).not.toContain('segredo')
})
