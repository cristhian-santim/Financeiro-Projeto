import type { Cents } from './money'
import { ymi } from './dates'
import type { Card } from './types'

/** Valor da parcela do cartão no mês `i`, respeitando o histórico de reajustes (`vh`). */
export function cardValueAt(p: Card, i: number): Cents {
  const e = (p.vh ?? []).filter((x) => ymi(x.m) <= i).sort((a, b) => (a.m < b.m ? -1 : 1)).pop()
  return e ? e.v : p.v
}

/** Cobranças de cartão do mês `i`, cada uma com o valor do mês e o número da parcela `k`. */
export function chargesAt(cards: Card[], i: number): { p: Card; k: number }[] {
  return cards
    .filter((p) => {
      const st = ymi(p.d)
      return i >= st && (p.m ? !p.e || i <= ymi(p.e) : i <= st + p.n - 1)
    })
    .map((p) => ({ p: { ...p, v: cardValueAt(p, i) }, k: i - ymi(p.d) + 1 }))
}
