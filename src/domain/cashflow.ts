import type { Cents } from './money'
import { paidAmount } from './status'
import type { Tx } from './types'

/** Ocorrência como a API entrega (só o que o fluxo precisa). */
export type FlowOccurrence = { ef: string; t: 'P' | 'R'; v: Cents; status: 'paid' | 'pend' | 'late' | 'part' | 'cancel'; pv: Cents | null; match: unknown }

export type CashFlow = { start: Cents; series: Cents[]; firstNegativeDay: number | null }

const sign = (t: 'R' | 'D' | 'P') => (t === 'R' ? 1 : -1)

/**
 * Fluxo de caixa do mês `ym` (porta do `agFlow`): saldo previsto dia a dia.
 * Parte do saldo já realizado antes do mês (só o pago/recebido) somado à abertura do ano (`opening`, 0 se "do ano");
 * o que ficou em aberto de antes entra no dia 1; no mês entram os lançamentos pela data e os vencimentos pendentes
 * pela data efetiva (os que já têm lançamento não contam duas vezes; parcial conta só o que falta).
 */
export function cashFlow({ ym, opening, txs, occs }: { ym: string; opening: Cents; txs: Tx[]; occs: FlowOccurrence[] }): CashFlow {
  const year = ym.slice(0, 4)
  const n = new Date(+year, +ym.slice(5, 7), 0).getDate()
  let start = opening
  let late = 0
  const delta = Array<Cents>(n + 1).fill(0)
  for (const t of txs) {
    if (t.h || t.ps === 'cancel') continue
    if (t.d.startsWith(`${year}-`) && t.d < `${ym}-01`) {
      start += sign(t.t) * paidAmount(t)
      late += sign(t.t) * (t.v - paidAmount(t))
    } else if (t.d.startsWith(ym)) delta[+t.d.slice(8)] += sign(t.t) * t.v
  }
  delta[1] += late
  for (const o of occs) {
    if (!o.ef.startsWith(ym) || o.status === 'paid' || o.status === 'cancel' || o.match) continue
    delta[+o.ef.slice(8)] += sign(o.t) * (o.v - (o.status === 'part' ? (o.pv ?? 0) : 0))
  }
  const series: Cents[] = []
  let run = start
  let firstNegativeDay: number | null = null
  for (let d = 1; d <= n; d++) {
    run += delta[d]
    series.push(run)
    if (run < 0 && firstNegativeDay === null) firstNegativeDay = d
  }
  return { start, series, firstNegativeDay }
}
