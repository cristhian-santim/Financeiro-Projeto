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

import { daysInMonth, effectiveDate, nominalDate, ymf } from './dates'
import type { AgendaState, Tx } from './types'

/** Último mês (índice) até onde as cobranças do cartão são lançadas: parcelado até a última parcela; mensal até 12 meses à frente ou o fim (`e`). */
export function cardTarget(p: Card, nowIndex: number): number {
  const st = ymi(p.d)
  const lim = nowIndex + 12
  return p.m ? Math.min(lim, p.e ? ymi(p.e) : lim) : st + p.n - 1
}

/** Data da cobrança `o` meses depois da primeira (dia limitado ao último do mês). */
export function installmentDate(p: Card, o: number): string {
  const [y, m, d] = p.d.split('-').map(Number)
  const t = y * 12 + m - 1 + o
  const yy = Math.floor(t / 12), mm = t % 12
  return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(d, daysInMonth(yy, mm + 1))).padStart(2, '0')}`
}

/** A cobrança em `d` ainda não venceu? Com agenda, vale a data efetiva do vencimento da fatura. */
export const chargeIsFuture = (d: string, ag: AgendaState | null, today: string, due?: number): boolean =>
  ag ? effectiveDate(nominalDate(d.slice(0, 7), due ?? ag.par.due), 'next', ag.hol) > today : d > today

/** Um cartão de crédito: dia de fechamento e dia de vencimento da fatura. O principal usa os parâmetros da agenda. */
export type CardAccount = { id: string; nome: string; close: number; due: number }
export const MAIN_CARD = 'principal'
export const isMainCard = (cc?: string | null): boolean => !cc || cc === MAIN_CARD

/** Cartão ao qual a compra pertence (cai no principal se o cartão não existir mais). */
export const accountOf = (p: Pick<Card, 'cc'>, accts: CardAccount[]): CardAccount | undefined =>
  accts.find((a) => a.id === (isMainCard(p.cc) ? MAIN_CARD : p.cc)) ?? accts.find((a) => a.id === MAIN_CARD)

/** Data da 1ª cobrança: compra até o fechamento entra na fatura do mês (vence no dia `due`); depois, na do mês seguinte. */
export function firstChargeDate(purchase: string, close: number, due: number): string {
  let fy = +purchase.slice(0, 4), fm = +purchase.slice(5, 7)
  if (+purchase.slice(8, 10) > close && ++fm > 12) { fm = 1; fy++ }
  return nominalDate(`${fy}-${String(fm).padStart(2, '0')}`, due)
}

/**
 * Porta do `fill()` do app antigo: para cada cartão, lança as cobranças que faltam (depois do marcador `x`)
 * até o mês-alvo. Devolve os lançamentos novos e o novo marcador `x` de cada cartão (sem alterar a entrada).
 */
export function materializeCharges(cards: Card[], ag: AgendaState | null, today: string, newId: () => string, dueOf?: (p: Card) => number | undefined): { added: Tx[]; x: Record<string, string> } {
  const nowIndex = ymi(today.slice(0, 7))
  const added: Tx[] = []
  const x: Record<string, string> = Object.fromEntries(cards.map((p) => [p.id, p.x ?? '']))
  for (const p of cards) {
    const st = ymi(p.d)
    const from = Math.max(st, p.x ? ymi(p.x) + 1 : st)
    const t = cardTarget(p, nowIndex)
    if (t < from) continue
    for (let i = from; i <= t; i++) {
      const o = i - st
      const d = installmentDate(p, o)
      added.push({
        id: newId(), d, s: p.m || p.n === 1 ? p.s : `${p.s} (${o + 1}/${p.n})`, t: 'D', c: p.c, v: cardValueAt(p, i),
        p: p.id, pe: p.pe || 'Casa', fp: 'crédito', ...(chargeIsFuture(d, ag, today, dueOf?.(p)) ? { ps: 'pend' as const } : {}),
      })
    }
    x[p.id] = ymf(t)
  }
  return { added, x }
}
