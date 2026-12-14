import { eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { cards, receivables, transactions } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { cardValueAt, materializeCharges, chargeIsFuture } from '@/domain/cards'
import { nominalDate, ymi } from '@/domain/dates'
import type { Card, Tx } from '@/domain/types'
import { newId } from './ids'
import { deleteTransactionsTx } from './transactions'
import { withWrite, type WriteTx } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const YM = /^\d{4}-\d{2}$/
const now = () => Date.now()
const p2 = (n: number) => String(n).padStart(2, '0')
const out = (r: any) => ({ ...fromRow(r, SPECS.cards), rev: r.rev })
const asDb = (tx: WriteTx) => tx as unknown as Db

export const listCards = (db: Db) => db.select().from(cards).all().map(out)

function insertTx(tx: WriteTx, t: Tx) {
  const { id, ...rest } = t
  tx.insert(transactions).values({ ...toRow(rest, SPECS.transactions, now()), id } as any).run()
}

/** Porta do `fill()`: lança as cobranças que faltam de todos os cartões e avança o marcador `x` (marcador interno: não muda a rev). */
export function materializeTx(tx: WriteTx, today: string): Tx[] {
  const st = readState(asDb(tx))
  const { added, x } = materializeCharges(st.cards, st.ag, today, newId)
  for (const t of added) insertTx(tx, t)
  for (const c of st.cards) if ((c.x ?? '') !== x[c.id]) tx.update(cards).set({ x: x[c.id], updatedAt: now() }).where(eq(cards.id, c.id)).run()
  return added
}

export function materializeCards(db: Db, app: string, today: string): { added: number } {
  return withWrite(db, { app, action: 'lançar cobranças dos cartões' }, (tx) => ({ added: materializeTx(tx, today).length }))
}

const CREATE_KEYS = new Set(['s', 'v', 'total', 'n', 'd', 'c', 'm', 'pe', 'rw', 'rx'])
const posInt = (v: unknown) => Number.isInteger(v) && (v as number) > 0

/** Porta do `addCard`. A 1ª cobrança cai na fatura do mês da compra, ou do seguinte se a compra for depois do fechamento. */
export function createCard(db: Db, app: string, b: unknown, today: string) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = b as Record<string, any>
  for (const k of Object.keys(o)) if (!CREATE_KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  const s = typeof o.s === 'string' ? o.s.trim() : ''
  const c = typeof o.c === 'string' ? o.c.trim() : ''
  if (!s || !c) throw bad('Informe descrição e categoria.')
  if (typeof o.d !== 'string' || !DATE.test(o.d)) throw bad('d deve ser a data da compra (AAAA-MM-DD).')
  if ('m' in o && typeof o.m !== 'boolean') throw bad('m deve ser verdadeiro ou falso.')
  if ('n' in o && (!Number.isInteger(o.n) || o.n < 0)) throw bad('n deve ser inteiro, zero ou mais.')
  for (const k of ['v', 'total', 'rx']) if (k in o && !posInt(o[k])) throw bad(`${k} deve ser inteiro de centavos maior que zero.`)
  for (const k of ['pe', 'rw']) if (k in o && typeof o[k] !== 'string') throw bad(`${k} deve ser texto.`)
  const m = o.m === true
  const n = m ? 0 : Math.max(1, o.n ?? 1)
  const v: number | undefined = o.v ?? (o.total ? Math.round(o.total / Math.max(n, 1)) : undefined)
  if (!v) throw bad('Informe o valor da parcela (v) ou o total.')
  return withWrite(db, { app, action: 'criar compra no cartão', a: s }, (tx) => {
    const ag = readState(asDb(tx), { tx: false }).ag
    let d = o.d as string
    if (ag) {
      let fy = +d.slice(0, 4), fm = +d.slice(5, 7)
      if (+d.slice(8) > ag.par.close && ++fm > 12) { fm = 1; fy++ }
      d = nominalDate(`${fy}-${p2(fm)}`, ag.par.due)
    }
    const id = 'c' + newId()
    const card = { id, s, v, n, d, c, m, x: '', pe: o.pe || 'Casa', pd0: o.d }
    tx.insert(cards).values({ ...toRow(card, SPECS.cards, now()), id } as any).run()
    let receivable: unknown = null
    if (o.rw) {
      const rid = 'r' + newId()
      tx.insert(receivables).values({ ...toRow({ w: o.rw, s, v: o.rx ?? v, c: id, k: c }, SPECS.receivables, now()), id: rid } as any).run()
      const r = tx.select().from(receivables).where(eq(receivables.id, rid)).get()!
      receivable = { ...fromRow(r, SPECS.receivables), rev: r.rev }
    }
    const added = materializeTx(tx, today)
    return { card: out(tx.select().from(cards).where(eq(cards.id, id)).get()), charges: added.filter((t) => t.p === id).length, receivable }
  })
}

const PATCH_KEYS = new Set(['s', 'v', 'c', 'pe', 'e'])

/** Porta do `cardSet`: o que muda no cartão acompanha as cobranças (valor só nas pendentes; nome mantém o sufixo (k/n)) e o a receber ligado. */
export function updateCard(db: Db, app: string, id: string, patch: unknown, check: (rev: number) => void) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw bad('Corpo inválido.')
  const b = { ...(patch as Record<string, any>) }
  for (const k of Object.keys(b)) if (!PATCH_KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  for (const k of ['s', 'c', 'pe']) if (k in b) {
    if (typeof b[k] !== 'string' || (k !== 'pe' && !b[k].trim())) throw bad(`${k} inválido.`)
    b[k] = b[k].trim()
  }
  if ('v' in b && !posInt(b.v)) throw bad('v deve ser inteiro de centavos maior que zero.')
  if ('e' in b && b.e !== '' && !(typeof b.e === 'string' && YM.test(b.e))) throw bad('e deve ser AAAA-MM.')
  return withWrite(db, { app, action: 'alterar compra no cartão', a: id }, (tx) => {
    const cur = tx.select().from(cards).where(eq(cards.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Compra não encontrada.')
    check(cur.rev)
    const row = toRow({ ...fromRow(cur, SPECS.cards), ...b }, SPECS.cards, now())
    tx.update(cards).set({ ...row, rev: cur.rev + 1, createdAt: cur.createdAt } as any).where(eq(cards.id, id)).run()
    for (const t of tx.select().from(transactions).where(eq(transactions.p, id)).all()) {
      const set: Record<string, any> = {}
      if ('s' in b) set.s = b.s + ((t.s.match(/ \(\d+\/\d+\)$/) || [''])[0])
      if ('v' in b && t.ps === 'pend') set.v = b.v
      if ('c' in b) set.c = b.c
      if ('pe' in b) set.pe = b.pe
      if (Object.keys(set).length) tx.update(transactions).set({ ...set, rev: t.rev + 1, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
    }
    for (const r of tx.select().from(receivables).where(eq(receivables.c, id)).all()) {
      const set: Record<string, any> = {}
      if ('s' in b) set.s = b.s
      if ('c' in b) set.k = b.c
      if (Object.keys(set).length) tx.update(receivables).set({ ...set, rev: r.rev + 1, updatedAt: now() }).where(eq(receivables.id, r.id)).run()
    }
    // encerrar a mensalidade (`endCard`): some tudo o que já tinha sido lançado depois do mês de término
    if (b.e) {
      const later = tx.select().from(transactions).where(eq(transactions.p, id)).all().filter((t) => t.d.slice(0, 7) > b.e)
      deleteTransactionsTx(tx, later.map((t) => t.id))
    }
    return out(tx.select().from(cards).where(eq(cards.id, id)).get())
  })
}

/** Porta do `delCard`: remove a compra, todas as cobranças lançadas e o a receber ligado. */
export function deleteCard(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir compra no cartão', a: id }, (tx) => {
    const cur = tx.select().from(cards).where(eq(cards.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Compra não encontrada.')
    check(cur.rev)
    deleteTransactionsTx(tx, tx.select({ id: transactions.id }).from(transactions).where(eq(transactions.p, id)).all().map((r) => r.id))
    tx.delete(receivables).where(eq(receivables.c, id)).run()
    tx.delete(cards).where(eq(cards.id, id)).run()
  })
}

function getCard(tx: WriteTx, id: string) {
  const cur = tx.select().from(cards).where(eq(cards.id, id)).get()
  if (!cur) throw new HttpError(404, 'not_found', 'Compra não encontrada.')
  return cur
}

/** Porta do `cardV`: o novo valor vale a partir do mês `from`; só as cobranças pendentes desse mês em diante mudam. */
export function setCardPrice(db: Db, app: string, id: string, value: unknown, from: unknown) {
  if (!posInt(value)) throw bad('value deve ser inteiro de centavos maior que zero.')
  if (typeof from !== 'string' || !YM.test(from)) throw bad('from deve ser AAAA-MM.')
  return withWrite(db, { app, action: 'novo valor da compra no cartão', a: id }, (tx) => {
    const cur = getCard(tx, id)
    const card = fromRow(cur, SPECS.cards) as Card
    card.vh = (card.vh ?? []).filter((e) => e.m !== from).concat([{ m: from, v: value as number }])
    tx.update(cards).set({ vh: JSON.stringify(card.vh), rev: cur.rev + 1, updatedAt: now() }).where(eq(cards.id, id)).run()
    for (const t of tx.select().from(transactions).where(eq(transactions.p, id)).all()) {
      if (t.ps !== 'pend' || t.d.slice(0, 7) < from) continue
      tx.update(transactions).set({ v: cardValueAt(card, ymi(t.d.slice(0, 7))), rev: t.rev + 1, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
    }
    return out(tx.select().from(cards).where(eq(cards.id, id)).get())
  })
}

/** Porta do `cardN`: troca o número de parcelas; apaga as pendentes, reescreve o sufixo (k/n) e lança de novo o que falta. */
export function setCardInstallments(db: Db, app: string, id: string, n: unknown, today: string) {
  if (!posInt(n)) throw bad('n deve ser inteiro maior que zero.')
  return withWrite(db, { app, action: 'parcelas da compra no cartão', a: id, b: String(n) }, (tx) => {
    const cur = getCard(tx, id)
    if (cur.m) throw bad('Mensalidade não tem número de parcelas.')
    if (cur.n === n) return { changed: false, card: out(cur) }
    const ym = today.slice(0, 7)
    const all = tx.select().from(transactions).where(eq(transactions.p, id)).all()
    const imp = !all.some((t) => t.d.slice(0, 7) <= ym)
    deleteTransactionsTx(tx, all.filter((t) => t.ps === 'pend').map((t) => t.id))
    const left = all.filter((t) => t.ps !== 'pend')
    for (const t of left) tx.update(transactions).set({ s: t.s.replace(/\/\d+\)$/, `/${n})`), rev: t.rev + 1, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
    const last = left.map((t) => t.d.slice(0, 7)).sort().pop() ?? ''
    tx.update(cards).set({ n: n as number, x: imp && last < ym ? ym : last, rev: cur.rev + 1, updatedAt: now() }).where(eq(cards.id, id)).run()
    materializeTx(tx, today)
    return { changed: true, card: out(tx.select().from(cards).where(eq(cards.id, id)).get()) }
  })
}

/** Porta do `cardCount`: lança a cobrança de um mês na data de vencimento da fatura. */
export function countCardCharge(db: Db, app: string, id: string, ym: unknown, today: string) {
  if (typeof ym !== 'string' || !YM.test(ym)) throw bad('ym deve ser AAAA-MM.')
  return withWrite(db, { app, action: 'contar cobrança do cartão', a: id, b: ym }, (tx) => {
    const cur = getCard(tx, id)
    const card = fromRow(cur, SPECS.cards) as Card
    const ag = readState(asDb(tx), { tx: false }).ag
    const d = nominalDate(ym, ag?.par.due ?? +card.d.slice(8))
    const k = ymi(ym) - ymi(card.d) + 1
    const t: Tx = {
      id: newId(), d, s: card.m || card.n === 1 ? card.s : `${card.s} (${k}/${card.n})`, t: 'D', c: card.c,
      v: cardValueAt(card, ymi(ym)), p: id, pe: card.pe || 'Casa', fp: 'crédito', ...(chargeIsFuture(d, ag, today) ? { ps: 'pend' as const } : {}),
    }
    insertTx(tx, t)
    const r = tx.select().from(transactions).where(eq(transactions.id, t.id)).get()!
    return { ...fromRow(r, SPECS.transactions), rev: r.rev }
  })
}
