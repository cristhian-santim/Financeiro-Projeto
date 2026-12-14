import { vi } from 'vitest'
import { DEFAULT_CFG } from '@/domain/config'
import type { Category, Tx } from '@/domain/types'

export type Call = { method: string; path: string; query: URLSearchParams; body: any; ifMatch: string | null }
type Row = Tx & { rev: number }

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const err = (status: number, code: string, message: string) => json(status, { error: { code, message } })

/** API simulada em memória (fetch global) com a mesma forma das rotas /api/v1 que a tela de lançamentos usa. */
type Out = Response | object | undefined
export type Route = (call: { path: string; query: URLSearchParams; body: any; ifMatch: string | null; method: string }) => Out | Promise<Out>

export function installMockApi(opts: { tx: Tx[]; cats?: Category[]; routes?: Route[] }) {
  const db = {
    tx: opts.tx.map((t, i) => ({ ...t, rev: 1, _n: i })) as (Row & { _n: number })[],
    cats: opts.cats ?? ([
      { n: 'Alimentação', t: 'D', g: 'Alimentação', c: '#2f6fb5' }, { n: 'Moradia', t: 'D', g: 'Moradia', c: '#d9583a' },
      { n: 'Salário V', t: 'R', g: 'Salário V', c: '#0e8a62' }, { n: 'Renda Extra', t: 'R', g: 'Renda Extra', c: '#d29a1f' },
    ] as Category[]),
    seq: 0,
  }
  const calls: Call[] = []
  const strip = ({ _n, ...r }: any) => r

  const list = (q: URLSearchParams) => {
    let rows = db.tx.filter((t) => (q.get('hidden') === '1' ? true : !t.h))
    const from = q.get('from'), to = q.get('to'), type = q.get('type'), cat = q.get('category'), person = q.get('person'), text = q.get('q'), status = q.get('status')
    if (from) rows = rows.filter((t) => t.d >= from)
    if (to) rows = rows.filter((t) => t.d <= to)
    if (type) rows = rows.filter((t) => t.t === type)
    if (cat) rows = rows.filter((t) => t.c === cat)
    if (person) rows = rows.filter((t) => (t.pe || 'Casa') === person)
    if (text) rows = rows.filter((t) => `${t.s} ${t.c} ${t.it ?? ''} ${t.pe ?? ''} ${t.nt ?? ''}`.toLowerCase().includes(text.toLowerCase()))
    if (status) {
      const today = '2026-12-14'
      const ok: Record<string, (t: Tx) => boolean> = {
        paid: (t) => !t.ps || t.ps === 'paid', late: (t) => t.ps === 'pend' && t.d < today,
        open: (t) => t.ps === 'pend' || t.ps === 'part', pend: (t) => t.ps === 'pend' && t.d >= today,
      }
      rows = rows.filter(ok[status] ?? (() => true))
    }
    rows = [...rows].sort((a, b) => b.d.localeCompare(a.d) || b._n - a._n)
    const limit = Math.min(Number(q.get('limit') ?? 50), 500)
    const off = q.get('cursor') ? Number(Buffer.from(q.get('cursor')!, 'base64url').toString()) : 0
    const page = rows.slice(off, off + limit)
    return { items: page.map(strip), nextCursor: off + limit < rows.length ? Buffer.from(String(off + limit)).toString('base64url') : null }
  }

  const handler = async (input: any, init: any = {}): Promise<Response> => {
    const url = new URL(String(input), 'http://localhost:3100')
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = new Headers(init.headers)
    const body = init.body ? JSON.parse(init.body) : undefined
    const path = url.pathname.replace(/^\/api\/v1/, '')
    calls.push({ method, path, query: url.searchParams, body, ifMatch: headers.get('if-match') })

    for (const r of opts.routes ?? []) {
      const out = await r({ path, query: url.searchParams, body, ifMatch: headers.get('if-match'), method })
      if (out instanceof Response) return out
      if (out !== undefined) return json(200, out)
    }
    if (method === 'GET' && path === '/transactions') return json(200, list(url.searchParams))
    if (method === 'GET' && path === '/categories') return json(200, { items: db.cats.map((c, i) => ({ id: i + 1, ...c, position: i, rev: 1, count: 0, total: 0 })) })
    if (method === 'GET' && path === '/settings/cfg') return json(200, { key: 'cfg', value: DEFAULT_CFG, rev: 1 })
    if (method === 'POST' && path === '/categories') {
      db.cats.push({ n: body.n, t: body.t, g: body.n, c: '#123456' })
      return json(201, { id: db.cats.length, ...body, g: body.n, c: '#123456', position: db.cats.length, rev: 1 })
    }
    if (method === 'POST' && path === '/transactions') {
      const id = body.id ?? `novo${++db.seq}`
      if (db.tx.some((t) => t.id === id)) return err(409, 'conflict', 'Já existe um lançamento com esse id.')
      const row = { ...body, id, rev: 1, _n: db.tx.length + 1000 }
      db.tx.push(row)
      return json(201, strip(row))
    }
    if (method === 'POST' && path === '/transactions/batch') {
      const ids: string[] = body.ids
      if (body.action === 'delete') db.tx = db.tx.filter((t) => !ids.includes(t.id))
      for (const t of db.tx.filter((x) => ids.includes(x.id))) {
        if (body.action === 'person') t.pe = body.person
        if (body.action === 'category' && t.t === body.type) t.c = body.category
        if (body.action === 'status') Object.assign(t, body.value === 'paid' ? { ps: undefined, pv: undefined, pd: '2026-12-14' } : body.value === 'pend' ? { ps: 'pend', pv: undefined, pd: undefined } : { ps: 'cancel' })
      }
      return json(200, { updated: ids.length })
    }
    const m = path.match(/^\/transactions\/([^/]+)$/)
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      const t = db.tx.find((x) => x.id === decodeURIComponent(m[1]))
      if (!t) return err(404, 'not_found', 'Lançamento não encontrado.')
      const im = headers.get('if-match')
      if (!im) return err(428, 'precondition_required', 'Envie If-Match.')
      if (im !== `"${t.rev}"`) return err(409, 'conflict', 'O lançamento foi alterado em outro lugar.')
      if (method === 'DELETE') { db.tx = db.tx.filter((x) => x !== t); return json(204) }
      for (const [k, v] of Object.entries(body)) { if (v === null) delete (t as any)[k]; else (t as any)[k] = v }
      t.rev += 1
      return json(200, strip(t))
    }
    if (method === 'POST' && /^\/agenda\/occurrences\/.+\/pay$/.test(path)) return json(200, { status: 'paid', txId: 'pago1' })
    return err(404, 'not_found', `mock sem rota: ${method} ${path}`)
  }
  vi.stubGlobal('fetch', vi.fn(handler))
  return { db, calls, ofKind: (method: string, path: RegExp | string) => calls.filter((c) => c.method === method && (typeof path === 'string' ? c.path === path : path.test(c.path))) }
}
