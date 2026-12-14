import { asc } from 'drizzle-orm'
import type { Db } from '@/server/db'
import * as t from '@/server/db/schema'
import type { AgendaState, State } from '@/domain/types'
import { SPECS, fromRow } from './tables'

/**
 * Lê o banco como o `State` do domínio (centavos). `opts.tx: false` deixa os lançamentos de fora (`tx: []`) para quem não os usa:
 * com centenas de milhares de linhas, carregá-las à toa custa tempo e memória.
 */
export function readState(db: Db, opts: { tx?: boolean } = {}): State {
  const all = <T>(table: any, order?: any): T[] => (order ? db.select().from(table).orderBy(order).all() : db.select().from(table).all()) as T[]
  const rows = (table: any, spec: any, order?: any) => all<any>(table, order).map((r) => fromRow(r, spec))

  const settings: Record<string, any> = Object.fromEntries(all<any>(t.settings).map((r) => [r.key, JSON.parse(r.value)]))

  const bud: State['bud'] = {}
  for (const r of all<any>(t.budgets)) (bud[r.ym] ??= {})[r.category] = r.v

  const loan: State['loan'] = 'loan.rate' in settings
    ? { rate: settings['loan.rate'], aportes: rows(t.loanAportes, SPECS.loanAportes), pag: rows(t.loanPayments, SPECS.loanPayments) } as any
    : null

  let ag: AgendaState | null = null
  if ('ag.start' in settings) {
    const st: AgendaState['st'] = {}
    const v: AgendaState['v'] = {}
    for (const r of all<any>(t.agendaOccurrences)) {
      const o = fromRow(r, SPECS.occurrences)
      if (Object.keys(o).length) st[r.key] = o as any
      if (r.valueOverride != null) v[r.key] = r.valueOverride
    }
    const hol = all<any>(t.agendaHolidays)
    ag = {
      start: settings['ag.start'],
      par: settings['ag.par'],
      items: rows(t.agendaItems, SPECS.agendaItems, asc(t.agendaItems.position)) as any,
      st,
      v,
      hol: {
        off: Object.fromEntries(hol.filter((h) => h.kind === 'off').map((h) => [h.d, true])),
        extra: hol.filter((h) => h.kind === 'extra').map((h) => ({ d: h.d, n: h.n })),
      },
    }
  }

  return {
    cats: rows(t.categories, SPECS.categories, asc(t.categories.position)) as any,
    tx: opts.tx === false ? [] : (rows(t.transactions, SPECS.transactions) as any),
    bud,
    cards: rows(t.cards, SPECS.cards) as any,
    dev: rows(t.devs, SPECS.devs) as any,
    open: settings.open ?? {},
    ms: settings.ms ?? {},
    ref: settings.ref ?? {},
    meta: settings.meta ?? {},
    cfg: settings.cfg ?? {},
    loan,
    rb: rows(t.receivables, SPECS.receivables) as any,
    ag,
    log: all<any>(t.log).filter((r) => r.app == null).map((r) => ({ t: r.t, n: r.n, ...(r.a != null && { a: r.a }), ...(r.b != null && { b: r.b }), ...(r.x != null && { x: r.x }) })),
  }
}
