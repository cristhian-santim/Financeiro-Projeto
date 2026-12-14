import type { Cents } from './money'
import { matchTransaction, occurrencesOf, occurrenceStatus } from './agenda'
import { paidAmount, txStatus } from './status'
import type { AgendaState, Card, Receivable, Tx, TxType } from './types'

/** Soma os valores, de um tipo ou de todos. */
export const sumBy = (a: Tx[], type?: TxType): Cents => a.reduce((s, x) => s + (!type || x.t === type ? x.v : 0), 0)

/** Total por mês (12 posições, janeiro a dezembro). */
export const monthlyTotals = (a: Tx[], type?: TxType): Cents[] =>
  Array.from({ length: 12 }, (_, i) => sumBy(a.filter((x) => +x.d.slice(5, 7) - 1 === i), type))

/** Total por categoria, do maior para o menor; soma zero ou negativa fica de fora. */
export function byCategory(a: Tx[], type: TxType): [string, Cents][] {
  const o: Record<string, Cents> = {}
  for (const x of a) if (x.t === type) o[x.c] = (o[x.c] || 0) + x.v
  return Object.entries(o).filter((e) => e[1] > 0).sort((p, q) => q[1] - p[1])
}

/** Visão "líquida": o que foi reembolsado por outra pessoa abate a despesa da categoria dela. */
export const netAdjust = (a: Tx[], rb: Receivable[]): Tx[] =>
  a.map((t) => (t.rw ? { ...t, t: 'D' as const, v: -t.v, c: rb.find((r) => r.w === t.rw)?.k || 'Outros' } : t))

export type PayStat = { dp: Cents; dg: Cents; rp: Cents; rg: Cents; late: Cents; rlate: Cents }

/** Previsto (p), pago (g) e atrasado de despesas (d) e receitas (r) do mês `ym`, com a agenda ainda não lançada. */
export function payStats(ym: string, ctx: { txs: Tx[]; agenda: AgendaState | null; cards: Card[]; today: string }): PayStat {
  const o: PayStat = { dp: 0, dg: 0, rp: 0, rg: 0, late: 0, rlate: 0 }
  for (const t of ctx.txs) {
    if (t.h || t.ps === 'cancel' || !t.d.startsWith(ym)) continue
    const k = t.t === 'D' ? 'd' : 'r'
    const g = paidAmount(t)
    o[`${k}p`] += t.v
    o[`${k}g`] += g
    if (txStatus(t, ctx.today) === 'late') {
      if (k === 'd') o.late += t.v - g
      else o.rlate += t.v - g
    }
  }
  if (ctx.agenda) {
    for (const c of occurrencesOf(ym, ctx.agenda, ctx.cards)) {
      const st = occurrenceStatus(c, ctx.today)
      if (c.fat || st === 'paid' || st === 'cancel' || matchTransaction(c, ctx.txs)) continue
      const k = c.it.t === 'R' ? 'r' : 'd'
      const g = c.st && c.st.s === 'part' ? c.st.v ?? 0 : 0
      o[`${k}p`] += c.v
      o[`${k}g`] += g
      if (st === 'late') {
        if (k === 'd') o.late += c.v - g
        else o.rlate += c.v - g
      }
    }
  }
  return o
}

/** Saldo atual (só o pago e recebido) e previsto (com pendentes), a partir do saldo inicial. */
export const balances = (a: Tx[], opening: Cents): { atual: Cents; previsto: Cents } => ({
  atual: opening + a.reduce((s, t) => s + (t.t === 'R' ? 1 : -1) * paidAmount(t), 0),
  previsto: opening + sumBy(a, 'R') - sumBy(a, 'D'),
})
