import { eq, sql } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { receivables, transactions } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { receivablePlanned, receivableReceived } from '@/domain/receivables'
import { ymi } from '@/domain/dates'
import { createTransaction } from './transactions'
import { newId } from './ids'
import { withWrite } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const KEYS = new Set(['w', 's', 'v', 'c', 'k', 'm', 'd', 'e', 'n'])
const now = () => Date.now()
const out = (r: any) => ({ ...fromRow(r, SPECS.receivables), rev: r.rev })

export function validateReceivable(b: unknown, full: boolean): Record<string, any> {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = { ...(b as Record<string, any>) }
  for (const k of Object.keys(o)) if (!KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  if (full || 'w' in o) {
    if (typeof o.w !== 'string' || !o.w.trim()) throw bad('Informe a pessoa.')
    o.w = o.w.trim()
  }
  if (full) {
    if (!Number.isInteger(o.v) || o.v <= 0) throw bad('Informe um valor maior que zero, em centavos inteiros.')
  } else if ('v' in o && (!Number.isInteger(o.v) || o.v < 0)) throw bad('Valor inválido (centavos inteiros, zero ou mais).')
  for (const k of ['s', 'c', 'k']) if (k in o && typeof o[k] !== 'string') throw bad(`${k} deve ser texto.`)
  if ('s' in o) o.s = o.s.trim()
  for (const k of ['d', 'e']) if (k in o && o[k] !== '' && !(typeof o[k] === 'string' && DATE.test(o[k]) || /^\d{4}-\d{2}$/.test(o[k]))) throw bad(`${k} deve ser uma data.`)
  if ('n' in o && (!Number.isInteger(o.n) || o.n < 0)) throw bad('n deve ser inteiro, zero ou mais.')
  if ('m' in o && typeof o.m !== 'boolean') throw bad('m deve ser verdadeiro ou falso.')
  return o
}

/** Itens; com `ym` (AAAA-MM) soma previsto e recebido do mês, no total e por pessoa. */
export function listReceivables(db: Db, ym?: string) {
  const items = db.select().from(receivables).all().map(out)
  if (ym === undefined) return { items }
  if (!/^\d{4}-\d{2}$/.test(ym)) throw bad('ym deve ser AAAA-MM.')
  const st = readState(db)
  const y = +ym.slice(0, 4), m = +ym.slice(5) - 1
  const byPerson: Record<string, { planned: number; received: number }> = {}
  for (const w of new Set(st.rb.map((r) => r.w))) {
    byPerson[w] = { planned: receivablePlanned(w, ymi(ym), st.rb, st.cards), received: receivableReceived(w, y, m, st.tx) }
  }
  const sum = (k: 'planned' | 'received') => Object.values(byPerson).reduce((s, p) => s + p[k], 0)
  // o ano do mês consultado: previsto = soma dos 12 meses; recebido = o ano todo (`m < 0`)
  const yearByPerson: Record<string, { planned: number; received: number }> = {}
  for (const w of Object.keys(byPerson)) {
    let planned = 0
    for (let m = 0; m < 12; m++) planned += receivablePlanned(w, y * 12 + m, st.rb, st.cards)
    yearByPerson[w] = { planned, received: receivableReceived(w, y, -1, st.tx) }
  }
  const ysum = (k: 'planned' | 'received') => Object.values(yearByPerson).reduce((s, p) => s + p[k], 0)
  return { items, month: { ym, planned: sum('planned'), received: sum('received'), byPerson, year: { planned: ysum('planned'), received: ysum('received'), byPerson: yearByPerson } } }
}

/** Porta do `rbAdd`: sem `s` usa o nome; `m` (mensal) é verdadeiro quando `n` é 0. */
export function createReceivable(db: Db, app: string, input: Record<string, any>) {
  const id = 'r' + newId()
  const n = input.n ?? 0
  const item = { ...input, s: input.s || input.w, n, m: input.m ?? n === 0 }
  return withWrite(db, { app, action: 'criar a receber', a: id }, (tx) => {
    tx.insert(receivables).values({ ...toRow(item, SPECS.receivables, now()), id } as any).run()
    return out(tx.select().from(receivables).where(eq(receivables.id, id)).get())
  })
}

/** Porta do `rbSet`: renomear a pessoa atualiza `rw` de todos os lançamentos dela. */
export function updateReceivable(db: Db, app: string, id: string, patch: Record<string, any>, check: (rev: number) => void) {
  return withWrite(db, { app, action: 'alterar a receber', a: id }, (tx) => {
    const cur = tx.select().from(receivables).where(eq(receivables.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Item não encontrado.')
    check(cur.rev)
    const set: Record<string, any> = { ...patch }
    for (const k of Object.keys(set)) if (typeof set[k] === 'boolean') set[k] = set[k] ? 1 : 0
    if (patch.w && patch.w !== cur.w) tx.update(transactions).set({ rw: patch.w, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(eq(transactions.rw, cur.w)).run()
    tx.update(receivables).set({ ...set, rev: cur.rev + 1, updatedAt: now() }).where(eq(receivables.id, id)).run()
    return out(tx.select().from(receivables).where(eq(receivables.id, id)).get())
  })
}

export function deleteReceivable(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir a receber', a: id }, (tx) => {
    const cur = tx.select().from(receivables).where(eq(receivables.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Item não encontrado.')
    check(cur.rev)
    tx.delete(receivables).where(eq(receivables.id, id)).run()
  })
}

/** Porta do `rbRecv`: registra a receita da pessoa (categoria "Renda Extra", ligada por `rw`). */
export function receiveReceivable(db: Db, app: string, id: string, b: unknown, today: string) {
  const o = b as { value?: unknown; date?: unknown } | null
  if (!o || !Number.isInteger(o.value) || (o.value as number) <= 0) throw bad('Informe o valor recebido (centavos inteiros, maior que zero).')
  if (o.date !== undefined && (typeof o.date !== 'string' || !DATE.test(o.date))) throw bad('date deve ser AAAA-MM-DD.')
  const r = db.select().from(receivables).where(eq(receivables.id, id)).get()
  if (!r) throw new HttpError(404, 'not_found', 'Item não encontrado.')
  return createTransaction(db, app, { d: (o.date as string) ?? today, s: r.w, t: 'R', c: 'Renda Extra', v: o.value, rw: r.w, pe: 'Casa', fp: '' })
}
