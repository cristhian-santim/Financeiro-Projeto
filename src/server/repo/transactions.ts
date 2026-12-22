import { eq, inArray, sql } from 'drizzle-orm'
import { prepared, type Db } from '@/server/db'
import { transactions, agendaOccurrences } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import type { Tx } from '@/domain/types'
import { newId } from './ids'
import { withWrite, type WriteTx } from './withWrite'

export type TxOut = Tx & { rev: number }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const STR_FIELDS = ['s', 'pe', 'fp', 'it', 'hc', 'dv', 'nt', 'rw', 'ag', 'p', 'pd'] as const
const KNOWN = new Set<string>(['id', 'd', 't', 'c', 'v', 'pv', 'h', 'sd', 'ps', ...STR_FIELDS])
const bad = (message: string) => new HttpError(400, 'validation', message)

/** Valida o corpo de POST (`full`) ou PATCH (parcial). Valores monetários são centavos inteiros. */
export function validateTx(b: unknown, full: boolean): Record<string, any> {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = b as Record<string, any>
  for (const k of Object.keys(o)) if (!KNOWN.has(k) || (!full && k === 'id')) throw bad(`Campo desconhecido: ${k}.`)
  const has = (k: string) => k in o && o[k] !== undefined
  if (full || has('d')) if (typeof o.d !== 'string' || !DATE.test(o.d)) throw bad('Informe a data (AAAA-MM-DD).')
  if (full || has('c')) if (typeof o.c !== 'string' || !o.c.trim()) throw bad('Informe a categoria.')
  if (full || has('t')) if (o.t !== 'R' && o.t !== 'D') throw bad('Tipo deve ser R ou D.')
  if (full || has('v')) if (!Number.isInteger(o.v) || !(o.v > 0)) throw bad('Informe um valor maior que zero, em centavos inteiros.')
  if (has('pv') && o.pv !== null && (!Number.isInteger(o.pv) || o.pv < 0)) throw bad('pv deve ser inteiro de centavos.')
  if (has('s') && typeof o.s !== 'string') throw bad('s deve ser texto.')
  for (const k of STR_FIELDS) if (has(k) && o[k] !== null && typeof o[k] !== 'string') throw bad(`${k} deve ser texto.`)
  for (const k of ['h', 'sd']) if (has(k) && o[k] !== null && o[k] !== 0 && o[k] !== 1) throw bad(`${k} deve ser 0 ou 1.`)
  if (has('ps') && o.ps !== null && !['paid', 'pend', 'part', 'cancel'].includes(o.ps)) throw bad('ps inválido.')
  if (has('id') && (typeof o.id !== 'string' || !o.id)) throw bad('id inválido.')
  return o
}

const out = (row: any): TxOut => ({ ...fromRow(row, SPECS.transactions), rev: row.rev }) as TxOut

export type TxQuery = {
  from?: string; to?: string; type?: string; category?: string; status?: string; person?: string
  q?: string; hidden?: boolean; limit: number; cursor?: string; today: string
}

/** O SQL da listagem e seus parâmetros (o limite também é parâmetro: o mesmo SQL serve a qualquer página). */
export function listQuery(f: TxQuery): { sql: string; params: Record<string, any> } {
  const where: string[] = []
  const p: Record<string, any> = {}
  if (!f.hidden) where.push('(h is null or h = 0)')
  if (f.from) { where.push('d >= @from'); p.from = f.from }
  if (f.to) { where.push('d <= @to'); p.to = f.to }
  if (f.type) { where.push('t = @type'); p.type = f.type }
  if (f.category) { where.push('c = @category'); p.category = f.category }
  if (f.person) { where.push("coalesce(nullif(pe, ''), 'Casa') = @person"); p.person = f.person }
  if (f.status) {
    p.today = f.today
    const S: Record<string, string> = {
      paid: "(ps is null or ps = 'paid')",
      pend: "(ps = 'pend' and d >= @today)",
      late: "(ps = 'pend' and d < @today)",
      part: "ps = 'part'",
      cancel: "ps = 'cancel'",
      open: "(ps = 'pend' or ps = 'part')",
    }
    if (!S[f.status]) throw bad('status inválido.')
    where.push(S[f.status])
  }
  if (f.q) {
    // cada palavra precisa aparecer (sem acento e sem diferenciar maiúsculas) no texto do lançamento ou no valor
    // (728,35 · 728.35 · 2.844,91 · R$ 728). O valor é guardado em centavos, então é montado aqui como texto.
    const text = "norm(s || ' ' || c || ' ' || coalesce(it, '') || ' ' || coalesce(pe, '') || ' ' || coalesce(nt, ''))"
    const money = "(printf('%d,%02d', v / 100, v % 100) || ' ' || printf('%d.%02d', v / 100, v % 100))"
    const esc = (x: string) => '%' + x.replace(/[\\%_]/g, (c) => '\\' + c) + '%'
    const words = f.q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter((w) => w && w !== 'r$')
    words.forEach((w, i) => {
      const clauses = [`${text} like @q${i} escape '\\'`]
      p[`q${i}`] = esc(w.replace(/^r\$/, ''))
      if (/^r?\$?[\d.,]+$/.test(w)) {
        const n = w.replace(/^r?\$/, '')
        // "2.844,91" → "2844,91"; "728.35" continua valendo como decimal com ponto
        clauses.push(`${money} like @v${i} escape '\\'`)
        p[`v${i}`] = esc(n.includes(',') ? n.replace(/\./g, '') : n)
      }
      where.push(`(${clauses.join(' or ')})`)
    })
  }
  if (f.cursor) {
    const m = Buffer.from(f.cursor, 'base64url').toString().match(/^(\d{4}-\d{2}-\d{2})\|(\d+)$/)
    if (!m) throw bad('cursor inválido.')
    where.push('(d < @cd or (d = @cd and rowid < @crid))')
    p.cd = m[1]
    p.crid = Number(m[2])
  }
  p.lim = f.limit + 1
  return { sql: `select rowid as _rid, * from transactions ${where.length ? 'where ' + where.join(' and ') : ''} order by d desc, rowid desc limit @lim`, params: p }
}

export function listTransactions(db: Db, f: TxQuery): { items: TxOut[]; nextCursor: string | null } {
  const { sql, params } = listQuery(f)
  const rows = prepared(db, sql).all(params) as any[]
  const page = rows.slice(0, f.limit)
  const last = page[page.length - 1]
  return {
    items: page.map(out),
    nextCursor: rows.length > f.limit && last ? Buffer.from(`${last.d}|${last._rid}`).toString('base64url') : null,
  }
}

export function getTransaction(db: Db, id: string): TxOut | null {
  const r = db.select().from(transactions).where(eq(transactions.id, id)).get()
  return r ? out(r) : null
}

export function createTransaction(db: Db, app: string, input: Record<string, any>): TxOut {
  const id = input.id ?? newId()
  return withWrite(db, { app, action: 'criar lançamento', a: id }, (tx) => {
    if (tx.select().from(transactions).where(eq(transactions.id, id)).get()) throw new HttpError(409, 'conflict', 'Já existe um lançamento com esse id.')
    const { id: _i, ...rest } = input
    tx.insert(transactions).values({ ...toRow(rest, SPECS.transactions, Date.now()), id } as any).run()
    return out(tx.select().from(transactions).where(eq(transactions.id, id)).get())
  })
}

export function updateTransaction(db: Db, app: string, id: string, patch: Record<string, any>, check: (rev: number) => void): TxOut {
  return withWrite(db, { app, action: 'alterar lançamento', a: id }, (tx) => {
    const cur = tx.select().from(transactions).where(eq(transactions.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Lançamento não encontrado.')
    check(cur.rev)
    const set: Record<string, any> = { rev: cur.rev + 1, updatedAt: Date.now() }
    for (const [k, v] of Object.entries(patch)) set[k] = v
    tx.update(transactions).set(set).where(eq(transactions.id, id)).run()
    return out(tx.select().from(transactions).where(eq(transactions.id, id)).get())
  })
}

/** Remove lançamentos e limpa o status da ocorrência da agenda a que estavam ligados (o valor sobrescrito fica). */
export function deleteTransactionsTx(tx: WriteTx, ids: string[]): number {
  if (!ids.length) return 0
  const rows = tx.select().from(transactions).where(inArray(transactions.id, ids)).all()
  for (const r of rows) {
    if (!r.ag) continue
    tx.update(agendaOccurrences)
      .set({ s: null, d: null, v: null, tx: null, cr: null, ids: null, extra: null, updatedAt: Date.now() })
      .where(eq(agendaOccurrences.key, r.ag)).run()
    tx.delete(agendaOccurrences).where(sql`${agendaOccurrences.key} = ${r.ag} and ${agendaOccurrences.valueOverride} is null`).run()
  }
  tx.delete(transactions).where(inArray(transactions.id, ids)).run()
  return rows.length
}

export function deleteTransaction(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir lançamento', a: id }, (tx) => {
    const cur = tx.select().from(transactions).where(eq(transactions.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Lançamento não encontrado.')
    check(cur.rev)
    deleteTransactionsTx(tx, [id])
  })
}
