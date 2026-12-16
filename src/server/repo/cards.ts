import { eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { cards, receivables, transactions } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { accountOf, cardValueAt, chargeIsFuture, firstChargeDate, isMainCard, MAIN_CARD, materializeCharges, type CardAccount } from '@/domain/cards'
import { nominalDate, ymf, ymi } from '@/domain/dates'
import type { Card, Tx } from '@/domain/types'
import { newId } from './ids'
import { getSetting, putSetting } from './settings'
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

// ---------------------------------------------------------------- cartões (contas): fechamento e vencimento de cada um

type StoredAccounts = { mainName?: string; items: CardAccount[] }

/** O cartão principal usa os parâmetros da agenda (`ag.par`); os demais ficam na configuração interna `cartoes`. */
export function readAccounts(db: Db | WriteTx): { items: CardAccount[]; rev: number } {
  const par = getSetting<{ close: number; due: number }>(db, 'ag.par')?.value ?? { close: 15, due: 20 }
  const st = getSetting<StoredAccounts>(db, 'cartoes')
  const main: CardAccount = { id: MAIN_CARD, nome: st?.value.mainName || 'Cartão principal', close: par.close, due: par.due }
  return { items: [main, ...(st?.value.items ?? [])], rev: st?.rev ?? 0 }
}

const day31 = (v: unknown, what: string) => {
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 31) throw bad(`${what} deve ser um dia de 1 a 31.`)
  return v as number
}

/** Ao mudar o vencimento de um cartão, as cobranças ainda pendentes dele passam para o novo dia; as já pagas não mudam. */
function rescheduleAccount(tx: WriteTx, accts: CardAccount[], acct: CardAccount) {
  for (const row of tx.select().from(cards).all()) {
    const c = fromRow(row, SPECS.cards) as Card
    if (accountOf(c, accts)?.id !== acct.id) continue
    const nd = nominalDate(c.d.slice(0, 7), acct.due)
    if (nd !== c.d) tx.update(cards).set({ d: nd, rev: row.rev + 1, updatedAt: now() }).where(eq(cards.id, row.id)).run()
    for (const t of tx.select().from(transactions).where(eq(transactions.p, row.id)).all()) {
      if (t.ps !== 'pend') continue
      const d = nominalDate(t.d.slice(0, 7), acct.due)
      if (d !== t.d) tx.update(transactions).set({ d, rev: t.rev + 1, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
    }
  }
}

/** Salva a lista de cartões (o 1º é sempre o principal). `check` confere a rev da configuração (If-Match). */
export function saveAccounts(db: Db, app: string, input: unknown, check: (rev: number) => void) {
  if (!Array.isArray(input) || !input.length || input.length > 20) throw bad('Informe a lista de cartões (de 1 a 20).')
  const next: CardAccount[] = input.map((x: any, i) => {
    if (!x || typeof x !== 'object') throw bad('Cartão inválido.')
    const nome = typeof x.nome === 'string' ? x.nome.trim().slice(0, 40) : ''
    if (!nome) throw bad('Dê um nome para cada cartão.')
    const id = i === 0 ? MAIN_CARD : typeof x.id === 'string' && x.id && x.id !== MAIN_CARD ? x.id : 'k' + newId()
    return { id, nome, close: day31(x.close, 'O fechamento'), due: day31(x.due, 'O vencimento') }
  })
  if (new Set(next.map((a) => a.nome.toLowerCase())).size !== next.length) throw bad('Dois cartões não podem ter o mesmo nome.')
  return withWrite(db, { app, action: 'alterar cartões de crédito' }, (tx) => {
    const cur = readAccounts(tx)
    check(cur.rev)
    for (const a of cur.items) {
      if (a.id === MAIN_CARD || next.some((n) => n.id === a.id)) continue
      const used = tx.select().from(cards).all().some((r) => (fromRow(r, SPECS.cards) as Card).cc === a.id)
      if (used) throw bad(`O cartão ${a.nome} ainda tem compras. Mude as compras de cartão ou exclua-as antes de remover.`)
    }
    putSetting(tx, 'cartoes', { mainName: next[0].nome, items: next.slice(1) } satisfies StoredAccounts)
    const par = getSetting<{ close: number; due: number }>(tx, 'ag.par')
    if (par && (par.value.close !== next[0].close || par.value.due !== next[0].due)) putSetting(tx, 'ag.par', { ...par.value, close: next[0].close, due: next[0].due })
    for (const n of next) {
      const old = cur.items.find((a) => a.id === n.id)
      if (old && old.due !== n.due) rescheduleAccount(tx, next, n)
    }
    return readAccounts(tx)
  })
}

/** Porta do `fill()`: lança as cobranças que faltam de todos os cartões e avança o marcador `x` (marcador interno: não muda a rev). */
export function materializeTx(tx: WriteTx, today: string): Tx[] {
  const st = readState(asDb(tx))
  const accts = readAccounts(tx).items
  const { added, x } = materializeCharges(st.cards, st.ag, today, newId, (p) => accountOf(p, accts)?.due)
  for (const t of added) insertTx(tx, t)
  for (const c of st.cards) if ((c.x ?? '') !== x[c.id]) tx.update(cards).set({ x: x[c.id], updatedAt: now() }).where(eq(cards.id, c.id)).run()
  return added
}

export function materializeCards(db: Db, app: string, today: string): { added: number } {
  return withWrite(db, { app, action: 'lançar cobranças dos cartões' }, (tx) => ({ added: materializeTx(tx, today).length }))
}

const CREATE_KEYS = new Set(['s', 'v', 'total', 'n', 'd', 'c', 'm', 'pe', 'rw', 'rx', 'cc'])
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
  for (const k of ['pe', 'rw', 'cc']) if (k in o && typeof o[k] !== 'string') throw bad(`${k} deve ser texto.`)
  const m = o.m === true
  const n = m ? 0 : Math.max(1, o.n ?? 1)
  const v: number | undefined = o.v ?? (o.total ? Math.round(o.total / Math.max(n, 1)) : undefined)
  if (!v) throw bad('Informe o valor da parcela (v) ou o total.')
  return withWrite(db, { app, action: 'criar compra no cartão', a: s }, (tx) => {
    const ag = readState(asDb(tx), { tx: false }).ag
    const accts = readAccounts(tx).items
    if (o.cc && !isMainCard(o.cc) && !accts.some((a) => a.id === o.cc)) throw bad('Cartão não encontrado.')
    const acct = accountOf({ cc: o.cc }, accts)!
    const d = ag ? firstChargeDate(o.d, acct.close, acct.due) : (o.d as string)
    const id = 'c' + newId()
    const card = { id, s, v, n, d, c, m, x: '', pe: o.pe || 'Casa', pd0: o.d, ...(isMainCard(o.cc) ? {} : { cc: o.cc }) }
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

const PATCH_KEYS = new Set(['s', 'v', 'c', 'pe', 'e', 'cc', 'pd0'])

/** Porta do `cardSet`: o que muda no cartão acompanha as cobranças (valor só nas pendentes; nome mantém o sufixo (k/n)) e o a receber ligado. */
export function updateCard(db: Db, app: string, id: string, patch: unknown, check: (rev: number) => void, today?: string) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw bad('Corpo inválido.')
  const b = { ...(patch as Record<string, any>) }
  for (const k of Object.keys(b)) if (!PATCH_KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  for (const k of ['s', 'c', 'pe']) if (k in b) {
    if (typeof b[k] !== 'string' || (k !== 'pe' && !b[k].trim())) throw bad(`${k} inválido.`)
    b[k] = b[k].trim()
  }
  if ('v' in b && !posInt(b.v)) throw bad('v deve ser inteiro de centavos maior que zero.')
  if ('e' in b && b.e !== '' && !(typeof b.e === 'string' && YM.test(b.e))) throw bad('e deve ser AAAA-MM.')
  if ('cc' in b && typeof b.cc !== 'string') throw bad('cc deve ser texto.')
  if ('pd0' in b && !(typeof b.pd0 === 'string' && DATE.test(b.pd0))) throw bad('pd0 deve ser a data da compra (AAAA-MM-DD).')
  if (isMainCard(b.cc)) b.cc = undefined
  return withWrite(db, { app, action: 'alterar compra no cartão', a: id }, (tx) => {
    const cur = tx.select().from(cards).where(eq(cards.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Compra não encontrada.')
    check(cur.rev)
    const before = fromRow(cur, SPECS.cards) as Card
    const next: Record<string, any> = { ...before, ...b }
    // trocar o cartão ou a data da compra muda a fatura da 1ª cobrança: as cobranças já lançadas andam junto
    let shift: string | null = null
    let shiftDue = 0
    if ('cc' in b || 'pd0' in b) {
      const accts = readAccounts(tx).items
      if (b.cc && !accts.some((a) => a.id === b.cc)) throw bad('Cartão não encontrado.')
      const acct = accountOf(next as Card, accts)!
      const ag = readState(asDb(tx), { tx: false }).ag
      const nd = ag ? firstChargeDate(next.pd0 ?? before.d, acct.close, acct.due) : (next.pd0 ?? before.d)
      if (nd !== before.d) {
        shift = nd
        shiftDue = acct.due
        const delta = ymi(nd.slice(0, 7)) - ymi(before.d.slice(0, 7))
        next.d = nd
        if (before.x) next.x = ymf(ymi(before.x) + delta)
        if (before.e) next.e = ymf(ymi(before.e) + delta)
      }
    }
    const row = toRow(next, SPECS.cards, now())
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
    if (shift) {
      const base = ymi(before.d.slice(0, 7))
      for (const t of tx.select().from(transactions).where(eq(transactions.p, id)).all()) {
        const d = nominalDate(ymf(ymi(shift.slice(0, 7)) + ymi(t.d.slice(0, 7)) - base), shiftDue)
        if (d !== t.d) tx.update(transactions).set({ d, rev: t.rev + 1, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
      }
      if (today) materializeTx(tx, today)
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
    const due = accountOf(card, readAccounts(tx).items)?.due ?? ag?.par.due ?? +card.d.slice(8)
    const d = nominalDate(ym, due)
    const k = ymi(ym) - ymi(card.d) + 1
    const t: Tx = {
      id: newId(), d, s: card.m || card.n === 1 ? card.s : `${card.s} (${k}/${card.n})`, t: 'D', c: card.c,
      v: cardValueAt(card, ymi(ym)), p: id, pe: card.pe || 'Casa', fp: 'crédito', ...(chargeIsFuture(d, ag, today, due) ? { ps: 'pend' as const } : {}),
    }
    insertTx(tx, t)
    const r = tx.select().from(transactions).where(eq(transactions.id, t.id)).get()!
    return { ...fromRow(r, SPECS.transactions), rev: r.rev }
  })
}
