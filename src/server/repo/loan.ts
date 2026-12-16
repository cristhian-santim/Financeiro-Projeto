import { eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { loanAportes, loanPayments } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { loanAt } from '@/domain/loan'
import { newId } from './ids'
import { getSetting, putSetting } from './settings'
import { withWrite, type WriteTx } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const now = () => Date.now()

export type Kind = 'aportes' | 'payments'
const KINDS = {
  aportes: { table: loanAportes, spec: SPECS.loanAportes, keys: ['d', 'v', 's', 'cr'], label: 'aporte' },
  payments: { table: loanPayments, spec: SPECS.loanPayments, keys: ['d', 'v', 's', 'ps', 'cr'], label: 'pagamento' },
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
  if ('cr' in o && typeof o.cr !== 'string') throw bad('cr deve ser o código do credor.')
  if ('ps' in o && o.ps !== null && !['paid', 'pend', 'part', 'cancel'].includes(o.ps)) throw bad('ps inválido.')
  return o
}

/** Posição do empréstimo em `ref` (porta do `loanAt`) com taxa e movimentos. */
export function getLoan(db: Db, ref: string, credor: string = MAIN_LENDER) {
  if (!DATE.test(ref)) throw bad('ref deve ser AAAA-MM-DD.')
  const L = readLenders(db)
  const lender = L.items.find((l) => l.id === credor)
  if (!lender) throw new HttpError(404, 'not_found', 'Credor não encontrado.')
  const rate = getSetting<number>(db, 'loan.rate')
  if (credor === MAIN_LENDER && !rate) throw new HttpError(404, 'not_found', 'Empréstimo não configurado.')
  const aportes = db.select().from(loanAportes).all().map((r) => out('aportes', r)).filter((x: any) => crOf(x) === credor)
  const pag = db.select().from(loanPayments).all().map((r) => out('payments', r)).filter((x: any) => crOf(x) === credor)
  return {
    ref,
    credor: { id: lender.id, nome: lender.nome },
    rate: lender.rate,
    rateRev: credor === MAIN_LENDER ? rate!.rev : L.rev,
    ...loanAt({ rate: lender.rate, aportes: aportes as any, pag: pag as any }, ref),
    aportes,
    pag,
  }
}

// ---------------------------------------------------------------- credores (várias pessoas a quem eu devo)

export const MAIN_LENDER = 'principal'
export type Lender = { id: string; nome: string; rate: number }
type StoredLenders = { mainName?: string; items: Lender[] }
const crOf = (x: { cr?: string }) => x.cr || MAIN_LENDER

/** O credor principal (quem já estava no app, o pai) usa `loan.rate`; os demais ficam na configuração interna `loan.credores`. */
export function readLenders(db: Db | WriteTx): { items: Lender[]; rev: number } {
  const st = getSetting<StoredLenders>(db, 'loan.credores')
  const rate = getSetting<number>(db, 'loan.rate')?.value ?? 0.5
  return { items: [{ id: MAIN_LENDER, nome: st?.value.mainName || 'Pai', rate }, ...(st?.value.items ?? [])], rev: st?.rev ?? 0 }
}

const rateOk = (r: unknown) => { if (typeof r !== 'number' || !Number.isFinite(r) || r < 0) throw bad('Taxa inválida (número, zero ou mais).'); return r }
const saveLenders = (tx: WriteTx, mainName: string | undefined, items: Lender[]) => putSetting(tx, 'loan.credores', { mainName, items } satisfies StoredLenders)

/** Resumo de todos os credores na data `ref`. */
export function listLenders(db: Db, ref: string) {
  if (!DATE.test(ref)) throw bad('ref deve ser AAAA-MM-DD.')
  const L = readLenders(db)
  const aportes = db.select().from(loanAportes).all().map((r) => out('aportes', r))
  const pag = db.select().from(loanPayments).all().map((r) => out('payments', r))
  const items = L.items.map((l) => {
    const a = aportes.filter((x: any) => crOf(x) === l.id), p = pag.filter((x: any) => crOf(x) === l.id)
    return { ...l, ...loanAt({ rate: l.rate, aportes: a as any, pag: p as any }, ref), count: a.length + p.length }
  })
  return { ref, rev: L.rev, items, total: { principal: items.reduce((s, x) => s + x.principal, 0), balance: items.reduce((s, x) => s + x.balance, 0) } }
}

export function createLender(db: Db, app: string, b: unknown, check: (rev: number) => void) {
  if (!b || typeof b !== 'object') throw bad('Corpo inválido.')
  const o = b as Record<string, unknown>
  const nome = typeof o.nome === 'string' ? o.nome.trim().slice(0, 60) : ''
  if (!nome) throw bad('Informe o nome do credor.')
  const rate = 'rate' in o ? rateOk(o.rate) : 0.5
  return withWrite(db, { app, action: 'criar credor do empréstimo', a: nome }, (tx) => {
    const cur = readLenders(tx)
    check(cur.rev)
    if (cur.items.some((l) => l.nome.toLowerCase() === nome.toLowerCase())) throw bad('Já existe um credor com esse nome.')
    if (!getSetting(tx, 'loan.rate')) putSetting(tx, 'loan.rate', 0.5)
    const lender: Lender = { id: 'k' + newId(), nome, rate }
    saveLenders(tx, cur.items[0].nome === 'Pai' ? undefined : cur.items[0].nome, [...cur.items.slice(1), lender])
    return lender
  })
}

export function updateLender(db: Db, app: string, id: string, b: unknown, check: (rev: number) => void) {
  if (!b || typeof b !== 'object') throw bad('Corpo inválido.')
  const o = b as Record<string, unknown>
  for (const k of Object.keys(o)) if (k !== 'nome' && k !== 'rate') throw bad(`Campo desconhecido: ${k}.`)
  const nome = 'nome' in o ? (typeof o.nome === 'string' ? o.nome.trim().slice(0, 60) : '') : undefined
  if (nome === '') throw bad('Informe o nome do credor.')
  const rate = 'rate' in o ? rateOk(o.rate) : undefined
  return withWrite(db, { app, action: 'alterar credor do empréstimo', a: id }, (tx) => {
    const cur = readLenders(tx)
    check(cur.rev)
    const l = cur.items.find((x) => x.id === id)
    if (!l) throw new HttpError(404, 'not_found', 'Credor não encontrado.')
    if (nome && cur.items.some((x) => x.id !== id && x.nome.toLowerCase() === nome.toLowerCase())) throw bad('Já existe um credor com esse nome.')
    const next = cur.items.map((x) => (x.id === id ? { ...x, ...(nome ? { nome } : {}), ...(rate !== undefined ? { rate } : {}) } : x))
    if (id === MAIN_LENDER && rate !== undefined) putSetting(tx, 'loan.rate', rate)
    saveLenders(tx, next[0].nome, next.slice(1).map((x) => ({ ...x })))
    return next.find((x) => x.id === id)!
  })
}

export function deleteLender(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir credor do empréstimo', a: id }, (tx) => {
    const cur = readLenders(tx)
    check(cur.rev)
    if (id === MAIN_LENDER) throw bad('O primeiro credor não pode ser removido; você pode renomeá-lo.')
    if (!cur.items.some((x) => x.id === id)) throw new HttpError(404, 'not_found', 'Credor não encontrado.')
    const used = [...tx.select().from(loanAportes).all(), ...tx.select().from(loanPayments).all()].some((r) => crOf(fromRow(r, SPECS.loanAportes) as any) === id)
    if (used) throw bad('Esse credor ainda tem aportes ou pagamentos. Exclua-os antes de remover o credor.')
    saveLenders(tx, cur.items[0].nome, cur.items.slice(1).filter((x) => x.id !== id))
  })
}

export function addMovement(db: Db, app: string, kind: Kind, input: Record<string, any>) {
  const id = newId()
  return withWrite(db, { app, action: `criar ${KINDS[kind].label}`, a: id }, (tx) => {
    const cr = input.cr && input.cr !== MAIN_LENDER ? (input.cr as string) : undefined
    if (cr && !readLenders(tx).items.some((l) => l.id === cr)) throw bad('Credor não encontrado.')
    if (!getSetting(tx, 'loan.rate')) putSetting(tx, 'loan.rate', 0.5)
    tx.insert(KINDS[kind].table).values({ ...toRow({ s: '', ...input, cr }, KINDS[kind].spec, now()), id } as any).run()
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
