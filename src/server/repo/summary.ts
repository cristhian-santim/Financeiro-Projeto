import { prepared, type Db } from '@/server/db'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { SPECS, fromRow } from '@/server/import/tables'
import type { Tx } from '@/domain/types'
import { balances, byCategory, categoryMonthly, calcOpeningFrom, monthlyTotals, netAdjust, openingFrom, payStats, sumBy, type YearNets } from '@/domain/aggregates'
import { today } from '@/server/clock'

/** As únicas leituras de lançamentos do resumo; todas por faixa de data, para usar o índice `tx_d`. */
export const SQL = {
  range: 'select * from transactions where d >= @from and d <= @to',
  /** Líquido por ano e tipo de tudo o que vem antes de `before` (sem ocultos nem cancelados). */
  nets: "select substr(d, 1, 4) as y, t, sum(v) as s from transactions where d < @before and (h is null or h = 0) and (ps is null or ps <> 'cancel') group by y, t",
  first: 'select min(d) as d from transactions',
}

const range = (db: Db, from: string, to: string): Tx[] =>
  (prepared(db, SQL.range).all({ from, to }) as any[]).map((r) => fromRow(r, SPECS.transactions) as unknown as Tx)

/** Primeiro ano com lançamento e líquido de cada ano anterior a `year`, por SQL agregado (sem carregar as linhas). */
function netsBefore(db: Db, year: number): YearNets {
  const first = (prepared(db, SQL.first).get() as { d: string | null }).d
  const net: Record<number, number> = {}
  for (const r of prepared(db, SQL.nets).all({ before: `${year}-01-01` }) as { y: string; t: string; s: number }[]) {
    net[+r.y] = (net[+r.y] ?? 0) + (r.t === 'R' ? r.s : -r.s)
  }
  return { first: first ? +first.slice(0, 4) : null, net }
}

const month = (ym: string) => ({ from: `${ym}-01`, to: `${ym}-31` })

export type SummaryQuery = { year: number; month?: number; person?: string; net: boolean }

/** Totais, por categoria, mensal e saldos — os mesmos números do painel do app antigo (`yt`/`mt`, `byc`, `mon`, `saldos`). */
export function summary(db: Db, q: SummaryQuery) {
  if (!Number.isInteger(q.year) || q.year < 1900 || q.year > 2200) throw new HttpError(400, 'validation', 'year inválido.')
  if (q.month !== undefined && (!Number.isInteger(q.month) || q.month < 1 || q.month > 12)) throw new HttpError(400, 'validation', 'month deve ser de 1 a 12.')
  const st = readState(db, { tx: false })
  const ok = (t: Tx) => !t.h && t.ps !== 'cancel'
  const yearRows = range(db, `${q.year}-01-01`, `${q.year}-12-31`)
  const live = yearRows.filter(ok)
  const people = q.person ? live.filter((t) => (t.pe || 'Casa') === q.person) : live
  const yearTx = q.net ? netAdjust(people, st.rb) : people
  const period = q.month ? yearTx.filter((t) => +t.d.slice(5, 7) === q.month) : yearTx
  const nets = netsBefore(db, q.year)
  const opening = openingFrom(q.year, nets, st.open)
  const ym = q.month ? `${q.year}-${String(q.month).padStart(2, '0')}` : today().slice(0, 7)
  let prev: { D: number; R: number } | null = null
  if (q.month) {
    const py = q.month === 1 ? q.year - 1 : q.year, pm = q.month === 1 ? 12 : q.month - 1
    const key = `${py}-${String(pm).padStart(2, '0')}`
    const all = range(db, month(key).from, month(key).to).filter((t) => ok(t) && (!q.person || (t.pe || 'Casa') === q.person))
    const pt = q.net ? netAdjust(all, st.rb) : all
    prev = { D: sumBy(pt, 'D'), R: sumBy(pt, 'R') }
  }
  const ymRows = ym.startsWith(`${q.year}-`) ? yearRows.filter((t) => t.d.startsWith(ym)) : range(db, month(ym).from, month(ym).to)
  return {
    year: q.year, month: q.month ?? null, person: q.person ?? null, net: q.net,
    totals: { D: sumBy(period, 'D'), R: sumBy(period, 'R') },
    byCategory: { D: byCategory(period, 'D'), R: byCategory(period, 'R') },
    matrix: { D: categoryMonthly(yearTx, 'D'), R: categoryMonthly(yearTx, 'R') },
    monthly: { D: monthlyTotals(yearTx, 'D'), R: monthlyTotals(yearTx, 'R') },
    opening: { value: opening, calculated: calcOpeningFrom(q.year, nets, st.open), manual: String(q.year) in st.open },
    balances: balances(yearTx, opening),
    prev,
    payStat: payStats(ym, { txs: ymRows, agenda: st.ag, cards: st.cards, today: today() }),
  }
}
