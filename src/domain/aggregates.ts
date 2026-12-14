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

/** O que o saldo de abertura precisa saber dos lançamentos: o primeiro ano com lançamento e o líquido (receitas − despesas) de cada ano. */
export type YearNets = { first: number | null; net: Record<number, Cents> }

/** Resume os lançamentos em `YearNets`. Ano com só lançamento oculto ou cancelado conta como "primeiro", mas com líquido zero. */
export function yearNetsOf(txs: Tx[]): YearNets {
  const n: YearNets = { first: null, net: {} }
  for (const t of txs) {
    const y = +t.d.slice(0, 4)
    if (n.first === null || y < n.first) n.first = y
    if (t.h || t.ps === 'cancel') continue
    n.net[y] = (n.net[y] ?? 0) + (t.t === 'R' ? t.v : -t.v)
  }
  return n
}

/** Saldo calculado dos anos anteriores (`calcOpen`): zero se não há lançamento antes de `year`. */
export const calcOpeningFrom = (year: number, n: YearNets, open: Record<string, Cents>): Cents =>
  n.first !== null && n.first < year ? openingFrom(year - 1, n, open) + (n.net[year - 1] ?? 0) : 0

/** Saldo de abertura do ano (`openOf`): o informado à mão, senão o calculado. */
export const openingFrom = (year: number, n: YearNets, open: Record<string, Cents>): Cents =>
  String(year) in open ? open[String(year)] : calcOpeningFrom(year, n, open)

export const calcOpening = (year: number, txs: Tx[], open: Record<string, Cents>): Cents => calcOpeningFrom(year, yearNetsOf(txs), open)
export const openingBalance = (year: number, txs: Tx[], open: Record<string, Cents>): Cents => openingFrom(year, yearNetsOf(txs), open)

/** Total por categoria e por mês (12 posições) — a matriz da tela de Análise. */
export function categoryMonthly(a: Tx[], type: TxType): Record<string, Cents[]> {
  const o: Record<string, Cents[]> = {}
  for (const x of a) if (x.t === type) (o[x.c] ??= Array(12).fill(0))[+x.d.slice(5, 7) - 1] += x.v
  return o
}
