import { eq, inArray, like, sql } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { agendaOccurrences, transactions } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { today } from '@/server/clock'
import { fromRow, SPECS, toRow } from '@/server/import/tables'
import { matchTransaction, occurrencesOf } from '@/domain/agenda'
import { formatBRL } from '@/domain/money'
import { newId } from './ids'
import { deleteTransactionsTx } from './transactions'
import { withWrite, type WriteTx } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const now = () => Date.now()

// ---------------------------------------------------------------- lote

export type BatchInput = {
  ids: string[]
  action: 'status' | 'category' | 'person' | 'delete'
  value?: 'paid' | 'pend' | 'cancel'
  category?: string
  type?: 'R' | 'D'
  person?: string
}

/** Muda o status como o `setPs` do app antigo (sem data nem valor: pago hoje). */
function statusSet(v: string, day: string): Record<string, any> {
  if (v === 'paid') return { ps: null, pv: null, pd: day }
  if (v === 'pend') return { ps: 'pend', pv: null, pd: null }
  return { ps: 'cancel', pv: null }
}

export function batchTransactions(db: Db, app: string, b: BatchInput): { updated: number } {
  if (!b || !Array.isArray(b.ids) || !b.ids.length || b.ids.some((i) => typeof i !== 'string')) throw bad('Informe a lista de ids.')
  if (!['status', 'category', 'person', 'delete'].includes(b.action)) throw bad('Ação inválida.')
  if (b.action === 'status' && !['paid', 'pend', 'cancel'].includes(b.value as string)) throw bad('Status inválido (paid, pend ou cancel).')
  if (b.action === 'category' && (!b.category || (b.type !== 'R' && b.type !== 'D'))) throw bad('Informe a categoria e o tipo (R ou D).')
  if (b.action === 'person' && !b.person) throw bad('Informe a pessoa.')
  const ids = [...new Set(b.ids)]

  return withWrite(db, { app, action: `lote: ${b.action}`, a: `${ids.length} lançamento(s)` }, (tx) => {
    const rows = tx.select().from(transactions).where(inArray(transactions.id, ids)).all()
    if (rows.length !== ids.length) throw new HttpError(404, 'not_found', 'Algum lançamento do lote não existe.')
    if (b.action === 'delete') return { updated: deleteTransactionsTx(tx, ids) }

    let targets = rows
    let set: Record<string, any>
    if (b.action === 'status') set = statusSet(b.value!, today())
    else if (b.action === 'category') {
      targets = rows.filter((r) => r.t === b.type)
      set = { c: b.category, dv: null }
    } else set = { pe: b.person }
    for (const r of targets) tx.update(transactions).set({ ...set, rev: r.rev + 1, updatedAt: now() }).where(eq(transactions.id, r.id)).run()
    return { updated: targets.length }
  })
}

// ---------------------------------------------------------------- ocorrências da agenda

function setOccStatus(tx: WriteTx, key: string, st: { s: string; d?: string; v?: number; tx?: string | null; cr?: number; ids?: unknown[] } | null) {
  const cols = st
    ? { s: st.s, d: st.d ?? null, v: st.v ?? null, tx: st.tx ?? null, cr: st.cr ?? null, ids: st.ids ? JSON.stringify(st.ids) : null, extra: null }
    : { s: null, d: null, v: null, tx: null, cr: null, ids: null, extra: null }
  tx.insert(agendaOccurrences)
    .values({ key, ...cols, rev: 1, createdAt: now(), updatedAt: now() })
    .onConflictDoUpdate({ target: agendaOccurrences.key, set: { ...cols, rev: sql`${agendaOccurrences.rev} + 1`, updatedAt: now() } })
    .run()
  if (!st) tx.delete(agendaOccurrences).where(sql`${agendaOccurrences.key} = ${key} and ${agendaOccurrences.valueOverride} is null`).run()
}

export function findOccurrence(db: Db, key: string) {
  const state = readState(db)
  const ym = key.split('|')[1]
  if (!state.ag || !ym) return { state, o: undefined }
  return { state, o: occurrencesOf(ym, state.ag, state.cards).find((x) => x.key === key) }
}

export type PayInput = { date: string; value: number; partial?: boolean }

/** Porta do `agPay`: liga ou cria o lançamento da ocorrência e marca como paga (ou parcial). */
export function payOccurrence(db: Db, app: string, key: string, b: PayInput): { status: 'paid' | 'part'; txId: string | null } {
  if (!b || typeof b.date !== 'string' || !DATE.test(b.date)) throw bad('Informe a data (AAAA-MM-DD).')
  if (!Number.isInteger(b.value) || b.value < 0) throw bad('Informe o valor em centavos inteiros (zero ou mais).')
  const { state, o } = findOccurrence(db, key)
  if (!o) throw new HttpError(404, 'not_found', 'Ocorrência não encontrada.')
  const ym = key.split('|')[1]
  const ip = !!b.partial && b.value < o.v
  const prev = o.st
  // pagar de novo (duplo clique, dois apps) criaria um segundo lançamento e contaria a despesa duas vezes
  if (prev?.s === 'paid') throw new HttpError(409, 'conflict', 'Esta ocorrência já foi paga. Desfaça o pagamento antes de pagar de novo.')

  return withWrite(db, { app, action: o.it.n, a: 'Pendente', b: ip ? 'Parcial' : o.it.t === 'R' ? 'Recebido' : 'Pago', x: `${formatBRL(b.value)} em ${b.date}` }, (tx) => {
    let id: string | null = null
    let cr = 0
    const ids: [string, string][] = []
    if (o.fat) {
      if (!ip) {
        for (const t of state.tx) {
          if (t.p && !t.h && t.d.startsWith(ym) && (t.ps === 'pend' || t.ps === 'part')) {
            ids.push([t.id, t.ps])
            tx.update(transactions).set({ ps: null, pv: null, pd: b.date, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(eq(transactions.id, t.id)).run()
          }
        }
      }
    } else {
      // depois de um pagamento parcial o lançamento já existe (ligado por `ag`): "quitar o restante" o atualiza
      const linked = prev?.s === 'part' && prev.tx ? state.tx.find((t) => t.id === prev.tx) : undefined
      const m = linked ?? matchTransaction(o, state.tx)
      if (linked) cr = prev?.cr ? 1 : 0 // o desfazer continua apagando o que o pagamento criou
      if (m) {
        id = m.id
        const set = ip ? { ps: 'part', pv: b.value, pd: b.date } : { d: b.date, v: b.value, ps: null, pv: null, pd: b.date }
        tx.update(transactions).set({ ag: key, ...set, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(eq(transactions.id, m.id)).run()
      } else {
        id = newId()
        cr = 1
        const t = { d: b.date, s: o.it.n, t: o.it.t === 'R' ? 'R' : 'D', c: o.it.c, v: ip ? o.v : b.value, pe: o.it.pe || 'Casa', fp: '', ag: key, pd: b.date, ...(ip ? { ps: 'part', pv: b.value } : {}), ...(o.it.rw ? { rw: o.it.rw } : {}) }
        tx.insert(transactions).values({ ...toRow(t, SPECS.transactions, now()), id } as any).run()
      }
    }
    setOccStatus(tx, key, { s: ip ? 'part' : 'paid', d: b.date, v: b.value, tx: id, cr, ids })
    return { status: ip ? 'part' : 'paid', txId: id } as const
  })
}

/** Porta do `agUndo`. */
export function undoOccurrence(db: Db, app: string, key: string): void {
  const cur = db.select().from(agendaOccurrences).where(eq(agendaOccurrences.key, key)).get()
  if (!cur || !cur.s) throw new HttpError(404, 'not_found', 'Ocorrência sem pagamento para desfazer.')
  const st = fromRow(cur, SPECS.occurrences) as { s: string; tx?: string; cr?: number; ids?: [string, string][] }
  withWrite(db, { app, action: key, a: st.s === 'part' ? 'Parcial' : 'Pago/Recebido', b: 'Pendente', x: 'desfeito' }, (tx) => {
    for (const [i, p] of st.ids ?? []) tx.update(transactions).set({ ps: p, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(eq(transactions.id, i)).run()
    if (st.tx) {
      if (st.cr) tx.delete(transactions).where(eq(transactions.id, st.tx)).run()
      else tx.update(transactions).set({ ag: null, pv: null, ps: 'pend', rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(eq(transactions.id, st.tx)).run()
    }
    setOccStatus(tx, key, null)
  })
}

/** Porta do `agCancel`. */
export function cancelOccurrence(db: Db, app: string, key: string): void {
  const { o } = findOccurrence(db, key)
  if (!o) throw new HttpError(404, 'not_found', 'Ocorrência não encontrada.')
  withWrite(db, { app, action: o.it.n, a: 'Pendente', b: 'Cancelado' }, (tx) => setOccStatus(tx, key, { s: 'cancel' }))
}
