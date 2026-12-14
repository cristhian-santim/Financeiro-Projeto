import fs from 'node:fs'
import { beforeEach } from 'vitest'
import { createTestDb, setDbForTests, type Db } from '@/server/db'
import { importState } from '@/server/import/importState'
import { createToken } from '@/server/auth'

export const FIXTURE = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8'))
export const TODAY = '2026-12-14'

/** Banco novo em memória com o fixture importado e um token "planilha", a cada teste. */
export function useFixtureDb() {
  const ctx = {} as { db: Db; token: string }
  beforeEach(() => {
    process.env.FINANCEIRO_TODAY = TODAY
    ctx.db = createTestDb()
    setDbForTests(ctx.db)
    importState(ctx.db, FIXTURE)
    ctx.token = createToken(ctx.db, 'planilha')
  })
  return ctx
}

export const call = (method: string, url: string, token: string | null, opts: { body?: unknown; ifMatch?: string | number } = {}) => {
  const headers: Record<string, string> = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (opts.ifMatch != null) headers['if-match'] = `"${opts.ifMatch}"`
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  return new Request(`http://localhost:3100${url}`, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined })
}
export const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) })
