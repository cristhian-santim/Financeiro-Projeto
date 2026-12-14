import { eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { loanAportes, loanPayments } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { loanAt } from '@/domain/loan'
import { newId } from './ids'
import { getSetting, putSetting } from './settings'
import { withWrite } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const now = () => Date.now()

export type Kind = 'aportes' | 'payments'
const KINDS = {
  aportes: { table: loanAportes, spec: SPECS.loanAportes, keys: ['d', 'v', 's'], label: 'aporte' },
  payments: { table: loanPayments, spec: SPECS.loanPayments, keys: ['d', 'v', 's', 'ps'], label: 'pagamento' },
} as const

export function kindOf(k: string): Kind {
  if (k !== 'aportes' && k !== 'payments') throw new HttpError(404, 'not_found', 'Recurso não encontrado.')
  return k
}

const out = (kind: Kind, r: any) => ({ ...fromRow(r, KINDS[kind].spec), rev: r.rev })

export function validateMovement(kind: Kind, b: unknown, full: boolean): Record<string, any> {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = b as Record<string, any>
  const keys: readonly string[] = KINDS[kind].keys
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw bad(`Campo desconhecido: ${k}.`)
  if (full || 'd' in o) if (typeof o.d !== 'string' || !DATE.test(o.d)) throw bad('Informe a data (AAAA-MM-DD).')
  if (full) {
    if (!Number.isInteger(o.v) || o.v <= 0) throw bad('Informe um valor maior que zero, em centavos inteiros.')
  } else if ('v' in o && (!Number.isInteger(o.v) || o.v < 0)) throw bad('Valor inválido (centavos inteiros, zero ou mais).')
  if ('s' in o && typeof o.s !== 'string') throw bad('s deve ser texto.')
  if ('ps' in o && o.ps !== null && !['paid', 'pend', 'part', 'cancel'].includes(o.ps)) throw bad('ps inválido.')
  return o
}

/** Posição do empréstimo em `ref` (porta do `loanAt`) com taxa e movimentos. */
export function getLoan(db: Db, ref: string) {
  if (!DATE.test(ref)) throw bad('ref deve ser AAAA-MM-DD.')
  const rate = getSetting<number>(db, 'loan.rate')
  const { loan } = readState(db, { tx: false })
  if (!rate || !loan) throw new HttpError(404, 'not_found', 'Empréstimo não configurado.')
  return {
    ref,
    rate: rate.value,
    rateRev: rate.rev,
    ...loanAt(loan, ref),
    aportes: db.select().from(loanAportes).all().map((r) => out('aportes', r)),
    pag: db.select().from(loanPayments).all().map((r) => out('payments', r)),
  }
}

export function addMovement(db: Db, app: string, kind: Kind, input: Record<string, any>) {
  const id = newId()
  return withWrite(db, { app, action: `criar ${KINDS[kind].label}`, a: id }, (tx) => {
    tx.insert(KINDS[kind].table).values({ ...toRow({ s: '', ...input }, KINDS[kind].spec, now()), id } as any).run()
    return out(kind, tx.select().from(KINDS[kind].table).where(eq(KINDS[kind].table.id, id)).get())
  })
}

export function updateMovement(db: Db, app: string, kind: Kind, id: string, patch: Record<string, any>, check: (rev: number) => void) {
  const T = KINDS[kind].table
  return withWrite(db, { app, action: `alterar ${KINDS[kind].label}`, a: id }, (tx) => {
    const cur = tx.select().from(T).where(eq(T.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Movimento não encontrado.')
    check(cur.rev)
    tx.update(T).set({ ...patch, rev: cur.rev + 1, updatedAt: now() } as any).where(eq(T.id, id)).run()
    return out(kind, tx.select().from(T).where(eq(T.id, id)).get())
  })
}

export function deleteMovement(db: Db, app: string, kind: Kind, id: string, check: (rev: number) => void): void {
  const T = KINDS[kind].table
  withWrite(db, { app, action: `excluir ${KINDS[kind].label}`, a: id }, (tx) => {
    const cur = tx.select().from(T).where(eq(T.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Movimento não encontrado.')
    check(cur.rev)
    tx.delete(T).where(eq(T.id, id)).run()
  })
}

/** Porta do `lRate`: taxa mensal em % (0,5 = 0,5% ao mês). */
export function setRate(db: Db, app: string, rate: unknown, check: (rev: number) => void) {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) throw bad('Taxa inválida (número, zero ou mais).')
  return withWrite(db, { app, action: 'alterar taxa do empréstimo', a: String(rate) }, (tx) => {
    const cur = getSetting(tx, 'loan.rate')
    if (!cur) throw new HttpError(404, 'not_found', 'Empréstimo não configurado.')
    check(cur.rev)
    return { rate, rev: putSetting(tx, 'loan.rate', rate) }
  })
}
