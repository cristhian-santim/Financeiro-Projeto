import type { Db } from '@/server/db'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { balances, byCategory, monthlyTotals, netAdjust, sumBy } from '@/domain/aggregates'

export type SummaryQuery = { year: number; month?: number; person?: string; net: boolean }

/** Totais, por categoria, mensal e saldos — os mesmos números do painel do app antigo (`yt`/`mt`, `byc`, `mon`, `saldos`). */
export function summary(db: Db, q: SummaryQuery) {
  if (!Number.isInteger(q.year) || q.year < 1900 || q.year > 2200) throw new HttpError(400, 'validation', 'year inválido.')
  if (q.month !== undefined && (!Number.isInteger(q.month) || q.month < 1 || q.month > 12)) throw new HttpError(400, 'validation', 'month deve ser de 1 a 12.')
  const st = readState(db)
  const live = st.tx.filter((t) => !t.h && t.ps !== 'cancel' && t.d.startsWith(`${q.year}-`))
  const people = q.person ? live.filter((t) => (t.pe || 'Casa') === q.person) : live
  const yearTx = q.net ? netAdjust(people, st.rb) : people
  const period = q.month ? yearTx.filter((t) => +t.d.slice(5, 7) === q.month) : yearTx
  return {
    year: q.year, month: q.month ?? null, person: q.person ?? null, net: q.net,
    totals: { D: sumBy(period, 'D'), R: sumBy(period, 'R') },
    byCategory: { D: byCategory(period, 'D'), R: byCategory(period, 'R') },
    monthly: { D: monthlyTotals(yearTx, 'D'), R: monthlyTotals(yearTx, 'R') },
    balances: balances(yearTx, st.open[String(q.year)] ?? 0),
  }
}
