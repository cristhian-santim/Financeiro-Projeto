import { and, eq, max, sql } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { agendaHolidays, agendaItems, agendaOccurrences, categories } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { matchTransaction, occurrenceStatus, occurrencesRange } from '@/domain/agenda'
import { holidays, ymf, ymi } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { newId } from './ids'
import { getSetting, putSetting } from './settings'
import { findOccurrence } from './txOps'
import { withWrite } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const YM = /^\d{4}-\d{2}$/
const now = () => Date.now()
const clamp31 = (v: unknown) => Math.max(1, Math.min(31, parseInt(String(v)) || 1))
const notFound = (what: string) => new HttpError(404, 'not_found', `${what} não encontrado.`)

// ---------------------------------------------------------------- itens

const ITEM_KEYS = new Set(['n', 't', 'c', 'pe', 'v', 'day', 'rule', 'fr', 's', 'e', 'mo', 'np', 'kw', 'rw', 'off'])
const itemOut = (r: any) => ({ ...fromRow(r, SPECS.agendaItems), rev: r.rev })

export function validateItem(b: unknown): Record<string, any> {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = { ...(b as Record<string, any>) }
  for (const k of Object.keys(o)) if (!ITEM_KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  if ('t' in o && o.t !== 'P' && o.t !== 'R') throw bad('t deve ser P ou R.')
  if ('rule' in o && !['keep', 'prev', 'next'].includes(o.rule)) throw bad('rule inválida.')
  if ('fr' in o && !['m', 'a', 'p', 'u'].includes(o.fr)) throw bad('fr inválida.')
  if ('v' in o && (!Number.isInteger(o.v) || o.v < 0)) throw bad('v deve ser inteiro de centavos, zero ou mais.')
  for (const k of ['n', 'c', 'pe', 'kw', 'rw', 'mo']) if (k in o && typeof o[k] !== 'string') throw bad(`${k} deve ser texto.`)
  for (const k of ['s', 'e']) if (k in o && o[k] !== '' && !(typeof o[k] === 'string' && YM.test(o[k]))) throw bad(`${k} deve ser AAAA-MM.`)
  if (typeof o.kw === 'string' && o.kw) {
    try { new RegExp(o.kw, 'i') } catch { throw bad(`Palavra-chave inválida: "${o.kw}" não é uma expressão regular válida.`) }
  }
  if ('off' in o && typeof o.off !== 'boolean') throw bad('off deve ser verdadeiro ou falso.')
  for (const k of ['day', 'np']) if (k in o) o[k] = o[k] === '' || o[k] == null ? null : clamp31(o[k])
  return o
}

export function listItems(db: Db) {
  return db.select().from(agendaItems).orderBy(agendaItems.position).all().map(itemOut)
}
export function getItem(db: Db, id: string) {
  const r = db.select().from(agendaItems).where(eq(agendaItems.id, id)).get()
  return r ? itemOut(r) : null
}

export function createItem(db: Db, app: string, input: Record<string, any>) {
  const start = getSetting<string>(db, 'ag.start')?.value
  if (!start) throw new HttpError(409, 'agenda_not_configured', 'A agenda ainda não foi configurada (importe um backup com agenda).')
  const id = 'g' + newId()
  return withWrite(db, { app, action: 'criar item da agenda', a: id }, (tx) => {
    const firstD = tx.select().from(categories).where(eq(categories.t, 'D')).orderBy(categories.position).get()
    const t = input.t ?? 'P'
    const item = { n: 'Novo item', t, c: firstD?.n ?? 'Outros', pe: 'Casa', v: 0, day: null, rule: t === 'R' ? 'prev' : 'next', fr: 'm', s: start, kw: '', rw: '', ...input }
    const pos = (tx.select({ m: max(agendaItems.position) }).from(agendaItems).get()?.m ?? -1) + 1
    tx.insert(agendaItems).values({ ...toRow(item, SPECS.agendaItems, now()), id, position: pos } as any).run()
    return itemOut(tx.select().from(agendaItems).where(eq(agendaItems.id, id)).get())
  })
}

/** Porta do `agSet`: trocar o tipo ajusta a regra; periodicidade `p` sem `np` vira 2. */
export function updateItem(db: Db, app: string, id: string, patch: Record<string, any>, check: (rev: number) => void) {
  return withWrite(db, { app, action: 'alterar item da agenda', a: id }, (tx) => {
    const cur = tx.select().from(agendaItems).where(eq(agendaItems.id, id)).get()
    if (!cur) throw notFound('Item')
    check(cur.rev)
    const set: Record<string, any> = { ...patch }
    for (const k of Object.keys(set)) if (typeof set[k] === 'boolean') set[k] = set[k] ? 1 : 0
    if (patch.t && patch.rule === undefined) set.rule = patch.t === 'R' ? 'prev' : 'next'
    if ((patch.fr ?? cur.fr) === 'p' && !(patch.np ?? cur.np)) set.np = 2
    tx.update(agendaItems).set({ ...set, rev: cur.rev + 1, updatedAt: now() }).where(eq(agendaItems.id, id)).run()
    return itemOut(tx.select().from(agendaItems).where(eq(agendaItems.id, id)).get())
  })
}

export function deleteItem(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir item da agenda', a: id }, (tx) => {
    const cur = tx.select().from(agendaItems).where(eq(agendaItems.id, id)).get()
    if (!cur) throw notFound('Item')
    check(cur.rev)
    tx.delete(agendaItems).where(eq(agendaItems.id, id)).run()
  })
}

// ---------------------------------------------------------------- parâmetros

export type AgendaParams = { close: number; due: number; rev: number }

export function getParams(db: Db): AgendaParams {
  const p = getSetting<{ close: number; due: number }>(db, 'ag.par')
  if (!p) throw new HttpError(409, 'agenda_not_configured', 'A agenda ainda não foi configurada.')
  return { ...p.value, rev: p.rev }
}

/** Porta do `agPar`: cada valor é limitado a 1–31. */
export function updateParams(db: Db, app: string, patch: unknown, check: (rev: number) => void): AgendaParams {
  if (!patch || typeof patch !== 'object') throw bad('Corpo inválido.')
  const b = patch as Record<string, unknown>
  for (const k of Object.keys(b)) if (k !== 'close' && k !== 'due') throw bad(`Campo desconhecido: ${k}.`)
  return withWrite(db, { app, action: 'alterar parâmetros da agenda' }, (tx) => {
    const cur = getSetting<{ close: number; due: number }>(tx, 'ag.par')
    if (!cur) throw new HttpError(409, 'agenda_not_configured', 'A agenda ainda não foi configurada.')
    check(cur.rev)
    const next = { ...cur.value }
    if ('close' in b) next.close = clamp31(b.close)
    if ('due' in b) next.due = clamp31(b.due)
    return { ...next, rev: putSetting(tx, 'ag.par', next) }
  })
}

// ---------------------------------------------------------------- feriados

export function listHolidays(db: Db, year: number) {
  const rows = db.select().from(agendaHolidays).all()
  const off = new Set(rows.filter((r) => r.kind === 'off').map((r) => r.d))
  return {
    year,
    holidays: holidays(year).map((h) => ({ ...h, off: off.has(h.d) })),
    extra: rows.filter((r) => r.kind === 'extra' && r.d.startsWith(`${year}-`)).map((r) => ({ d: r.d, n: r.n, rev: r.rev })),
  }
}

export function addExtraHoliday(db: Db, app: string, b: unknown) {
  const o = b as { d?: unknown; n?: unknown } | null
  if (!o || typeof o.d !== 'string' || !DATE.test(o.d) || typeof o.n !== 'string' || !o.n.trim()) throw bad('Informe data (AAAA-MM-DD) e nome.')
  return withWrite(db, { app, action: 'criar feriado extra', a: o.d }, (tx) => {
    const dup = tx.select().from(agendaHolidays).where(and(eq(agendaHolidays.d, o.d as string), eq(agendaHolidays.kind, 'extra'))).get()
    if (dup) throw new HttpError(409, 'conflict', 'Já existe um feriado extra nessa data.')
    tx.insert(agendaHolidays).values({ d: o.d as string, kind: 'extra', n: (o.n as string).trim(), rev: 1, createdAt: now(), updatedAt: now() }).run()
    return { d: o.d, n: (o.n as string).trim(), rev: 1 }
  })
}

export function deleteExtraHoliday(db: Db, app: string, d: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir feriado extra', a: d }, (tx) => {
    const cur = tx.select().from(agendaHolidays).where(and(eq(agendaHolidays.d, d), eq(agendaHolidays.kind, 'extra'))).get()
    if (!cur) throw notFound('Feriado extra')
    check(cur.rev)
    tx.delete(agendaHolidays).where(and(eq(agendaHolidays.d, d), eq(agendaHolidays.kind, 'extra'))).run()
  })
}

/** Liga ou desliga um feriado da lista (porta do `holTog`). Idempotente. */
export function setHolidayEnabled(db: Db, app: string, d: string, state: string): void {
  if (state !== 'enable' && state !== 'disable') throw bad('Estado deve ser enable ou disable.')
  if (!DATE.test(d) || !holidays(+d.slice(0, 4)).some((h) => h.d === d)) throw bad('A data não é um feriado da lista.')
  withWrite(db, { app, action: state === 'enable' ? 'ligar feriado' : 'desligar feriado', a: d }, (tx) => {
    if (state === 'enable') tx.delete(agendaHolidays).where(and(eq(agendaHolidays.d, d), eq(agendaHolidays.kind, 'off'))).run()
    else tx.insert(agendaHolidays).values({ d, kind: 'off', n: null, rev: 1, createdAt: now(), updatedAt: now() }).onConflictDoNothing().run()
  })
}

// ---------------------------------------------------------------- ocorrências

export function listOccurrences(db: Db, today: string, from?: string, to?: string) {
  const { ag, cards, tx: txs } = readState(db)
  if (!ag) return []
  const f = from ?? ag.start
  const t = to ?? ymf(ymi(today.slice(0, 7)) + 12)
  if (!YM.test(f) || !YM.test(t) || ymi(t) < ymi(f)) throw bad('Use from e to no formato AAAA-MM, com to >= from.')
  if (ymi(t) - ymi(f) >= 120) throw bad('O intervalo máximo é de 120 meses.')
  const revs = new Map(db.select({ key: agendaOccurrences.key, rev: agendaOccurrences.rev }).from(agendaOccurrences).all().map((r) => [r.key, r.rev]))
  return occurrencesRange(f, t, ag, cards).map((o) => ({
    key: o.key, itemId: o.it.id, n: o.it.n, t: o.it.t, c: o.it.c, pe: o.it.pe ?? null, v: o.v, nom: o.nom, ef: o.ef,
    status: occurrenceStatus(o, today), fat: !!o.fat, tx: o.st?.tx ?? null,
    // baixa: valor pago (total ou parcial) e data; `match`: lançamento solto que já corresponde à ocorrência (a baixa vai vincular a ele)
    rev: revs.get(o.key) ?? 0,
    pv: o.st && (o.st.s === 'paid' || o.st.s === 'part') ? (o.st.v ?? o.v) : null,
    pd: typeof o.st?.d === 'string' ? o.st.d : null,
    match: ((m) => (m ? { id: m.id, v: m.v } : null))(o.fat ? null : matchTransaction(o, txs)),
  }))
}

/** Porta do `agV`: valor sobrescrito de uma ocorrência. `If-Match` usa a rev da linha (0 se ainda não existe). */
export function setOccurrenceValue(db: Db, app: string, key: string, value: unknown, check: (rev: number) => void) {
  if (!Number.isInteger(value) || (value as number) < 0) throw bad('value deve ser inteiro de centavos, zero ou mais.')
  if (!findOccurrence(db, key).o) throw notFound('Ocorrência')
  return withWrite(db, { app, action: 'valor da ocorrência', a: key, b: formatBRL(value as number) }, (tx) => {
    const cur = tx.select().from(agendaOccurrences).where(eq(agendaOccurrences.key, key)).get()
    check(cur?.rev ?? 0)
    if (cur) tx.update(agendaOccurrences).set({ valueOverride: value as number, rev: cur.rev + 1, updatedAt: now() }).where(eq(agendaOccurrences.key, key)).run()
    else tx.insert(agendaOccurrences).values({ key, valueOverride: value as number, rev: 1, createdAt: now(), updatedAt: now() }).run()
    return { key, value: value as number, rev: (cur?.rev ?? 0) + 1 }
  })
}

// ---------------------------------------------------------------- .ics

/** Calendário (.ics) das ocorrências pendentes e atrasadas até 12 meses à frente, como o `agIcs`. */
export function buildIcs(db: Db, today: string): string {
  const { ag, cards } = readState(db, { tx: false })
  const esc = (s: unknown) => String(s).replace(/[,;\\]/g, ' ')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const occs = ag ? occurrencesRange(ag.start, ymf(ymi(today.slice(0, 7)) + 12), ag, cards) : []
  const open = occs.filter((o) => ['pend', 'late'].includes(occurrenceStatus(o, today)))
  const fdt = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meu Financeiro//PT-BR', 'CALSCALE:GREGORIAN',
    ...open.flatMap((o) => [
      'BEGIN:VEVENT',
      'UID:' + o.key.replace(/\W/g, '') + '@financeiro',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + o.ef.replace(/-/g, ''),
      'SUMMARY:' + (o.it.t === 'R' ? 'Receber' : 'Pagar') + ' - ' + esc(o.it.n) + ' ' + formatBRL(o.v).replace(/ /g, ' '),
      'DESCRIPTION:Data nominal ' + fdt(o.nom),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n')
}
