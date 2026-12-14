import type { Db } from '@/server/db'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { balances, byCategory, categoryMonthly, calcOpening, openingBalance, monthlyTotals, netAdjust, payStats, sumBy } from '@/domain/aggregates'
import { today } from '@/server/clock'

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
  const opening = openingBalance(q.year, st.tx, st.open)
  const ym = q.month ? `${q.year}-${String(q.month).padStart(2, '0')}` : today().slice(0, 7)
  let prev: { D: number; R: number } | null = null
  if (q.month) {
    const py = q.month === 1 ? q.year - 1 : q.year, pm = q.month === 1 ? 12 : q.month - 1
    const key = `${py}-${String(pm).padStart(2, '0')}`
    const all = st.tx.filter((t) => !t.h && t.ps !== 'cancel' && (!q.person || (t.pe || 'Casa') === q.person))
    const pt = (q.net ? netAdjust(all, st.rb) : all).filter((t) => t.d.startsWith(key))
    prev = { D: sumBy(pt, 'D'), R: sumBy(pt, 'R') }
  }
  return {
    year: q.year, month: q.month ?? null, person: q.person ?? null, net: q.net,
    totals: { D: sumBy(period, 'D'), R: sumBy(period, 'R') },
    byCategory: { D: byCategory(period, 'D'), R: byCategory(period, 'R') },
    matrix: { D: categoryMonthly(yearTx, 'D'), R: categoryMonthly(yearTx, 'R') },
    monthly: { D: monthlyTotals(yearTx, 'D'), R: monthlyTotals(yearTx, 'R') },
    opening: { value: opening, calculated: calcOpening(q.year, st.tx, st.open), manual: String(q.year) in st.open },
    balances: balances(yearTx, opening),
    prev,
    payStat: payStats(ym, { txs: st.tx, agenda: st.ag, cards: st.cards, today: today() }),
  }
}
