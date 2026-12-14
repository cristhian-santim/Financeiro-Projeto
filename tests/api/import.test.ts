import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { POST as importApi } from '@/app/api/v1/import/route'
import { GET as listTx } from '@/app/api/v1/transactions/route'
import { call, FIXTURE, useFixtureDb } from '../helpers/api'
import { fakeLegacyHtml } from '../helpers/legacyHtml'

const ctx = useFixtureDb()
const j = async (r: Response) => r.json() as Promise<any>
const count = (sql: string) => (ctx.db.$client.prepare(sql).get() as { c: number }).c
let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-import-'))
  process.env.FINANCEIRO_BACKUP_DIR = dir
})
afterEach(() => {
  delete process.env.FINANCEIRO_BACKUP_DIR
  fs.rmSync(dir, { recursive: true, force: true })
})

/** Como a interface chama: cookie de sessão (não Bearer). */
const post = (body: unknown, token: string | null = ctx.token, via: 'cookie' | 'bearer' = 'cookie') => {
  const req = call('POST', '/api/v1/import', via === 'bearer' ? token : null, { body })
  if (via === 'cookie' && token) req.headers.set('cookie', `fin_session=${encodeURIComponent(token)}`)
  return importApi(req)
}
const other = () => {
  const s = JSON.parse(JSON.stringify(FIXTURE))
  s.tx = s.tx.slice(0, 3)
  return s
}

describe('importar o HTML do app antigo', () => {
  const seed = () => ({ cats: [{ n: 'Mercado', t: 'D', c: '#111', g: 'Mercado' }], tx: [{ id: 'h1', d: '2026-01-05', s: 'Pão', t: 'D', c: 'Mercado', v: 10.5, pe: 'Casa', fp: '' }, { id: 'h2', d: '2026-01-06', s: 'Leite', t: 'D', c: 'Mercado', v: 7.25, pe: 'Casa', fp: '' }], bud: {}, cards: [], dev: [], open: {}, ref: {} })
  test('extrai os dados embutidos, aplica as migrações e substitui tudo (centavos exatos)', async () => {
    const r = await post({ replaceAll: true, html: fakeLegacyHtml(seed()) })
    expect(r.status).toBe(200)
    const out = await j(r)
    expect(out.report.transactions).toBe(2)
    expect(out.warnings).toEqual([]) // v2..v7 aplicadas pelo extrator
    expect(count('select sum(v) c from transactions')).toBe(1775)
  })
  test('HTML que não é o app antigo: 400 com mensagem clara e nada muda', async () => {
    const r = await post({ replaceAll: true, html: '<html><body>oi</body></html>' })
    expect(r.status).toBe(400)
    expect((await j(r)).error.message).toMatch(/não parece ser o Meu Financeiro antigo/i)
    expect(count('select count(*) c from transactions')).toBe(FIXTURE.tx.length)
  })
  test('token de app (Bearer) também não pode mandar HTML: 403', async () => {
    expect((await post({ replaceAll: true, html: fakeLegacyHtml(seed()) }, ctx.token, 'bearer')).status).toBe(403)
  })
})

describe('importar backup .json pela interface', () => {
  test('sem sessão: 401; token de app (Bearer): 403 — substituir tudo é só pela interface', async () => {
    expect((await post({ replaceAll: true, state: other() }, null)).status).toBe(401)
    expect((await post({ replaceAll: true, state: other() }, ctx.token, 'bearer')).status).toBe(403)
    expect(count('select count(*) c from transactions')).toBe(FIXTURE.tx.length)
  })
  test('substitui os dados, guarda uma cópia do banco anterior e mantém os tokens', async () => {
    const r = await post({ replaceAll: true, state: other() })
    expect(r.status).toBe(200)
    const out = await j(r)
    expect(out.report.transactions).toBe(3)
    expect(count('select count(*) c from transactions')).toBe(3)
    // a cópia de segurança tem os dados de antes
    expect(out.backup).toMatch(/^financeiro-\d{8}-\d{6}-\d{3}\.db$/)
    const Database = (await import('better-sqlite3')).default
    const old = new Database(path.join(dir, out.backup), { readonly: true })
    expect((old.prepare('select count(*) c from transactions').get() as any).c).toBe(FIXTURE.tx.length)
    old.close()
    // o token da sessão continua valendo e a lista mostra os dados novos
    const l = await listTx(call('GET', '/api/v1/transactions?limit=50', ctx.token))
    expect(l.status).toBe(200)
    expect((await j(l)).items).toHaveLength(3)
  })
  test('sem replaceAll: 400 e nada muda', async () => {
    expect((await post({ state: other() })).status).toBe(400)
    expect(count('select count(*) c from transactions')).toBe(FIXTURE.tx.length)
  })
  test('arquivo que não é um backup: 400 com mensagem clara e os dados continuam', async () => {
    const r = await post({ replaceAll: true, state: { tx: 'x', cats: [] } })
    expect(r.status).toBe(400)
    expect((await j(r)).error.message).toMatch(/não parece um backup|arquivo inválido/i)
    expect(count('select count(*) c from transactions')).toBe(FIXTURE.tx.length)
  })
  test('lançamento com valor inválido: 400 nomeando o lançamento; nada é gravado', async () => {
    const s = other()
    s.tx[1].v = 'abc'
    const r = await post({ replaceAll: true, state: s })
    expect(r.status).toBe(400)
    expect((await j(r)).error.message).toContain(s.tx[1].id)
    expect(count('select count(*) c from transactions')).toBe(FIXTURE.tx.length)
  })
  test('backup que não passou pelas migrações do app antigo: importa e avisa', async () => {
    const s = other()
    s.meta = {}
    const out = await j(await post({ replaceAll: true, state: s }))
    expect(out.warnings.join(' ')).toMatch(/migra/i)
  })
  test('a importação fica no log com o app de origem', async () => {
    await post({ replaceAll: true, state: other() })
    expect(count("select count(*) c from log where n = 'importação'")).toBe(1)
  })
})
