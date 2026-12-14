import type { Cents } from './money'
import { ymi } from './dates'
import { paidAmount } from './status'
import type { Card, Receivable, Tx } from './types'

/** O recebível vale no mês `i` (índice absoluto)? Ligado a cartão, segue as parcelas dele. */
export function receivableActive(r: Receivable, i: number, cards: Card[]): boolean {
  let start: string | undefined, monthly: boolean | undefined, end: string | undefined, n: number | undefined
  if (r.c) {
    const p = cards.find((x) => x.id === r.c)
    if (!p) return false
    ;({ d: start, m: monthly, e: end, n } = p)
  } else {
    ;({ d: start, m: monthly, e: end, n } = r)
  }
  if (!start) return false
  const st = ymi(start)
  return i >= st && (monthly ? !end || i <= ymi(end) : i <= st + (n ?? 0) - 1)
}

/** Previsto de `w` no mês `i`. */
export const receivablePlanned = (w: string, i: number, rb: Receivable[], cards: Card[]): Cents =>
  rb.filter((r) => r.w === w && receivableActive(r, i, cards)).reduce((s, r) => s + r.v, 0)

/** Recebido de `w` no mês `m` (0–11) do ano `y`; `m < 0` soma o ano inteiro. */
export const receivableReceived = (w: string, y: number, m: number, txs: Tx[]): Cents => {
  const prefix = m < 0 ? `${y}-` : `${y}-${String(m + 1).padStart(2, '0')}`
  return txs.filter((t) => t.rw === w && t.d.startsWith(prefix)).reduce((s, t) => s + paidAmount(t), 0)
}
