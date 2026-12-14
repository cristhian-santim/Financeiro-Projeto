import { chargesAt } from './cards'
import { ymi } from './dates'
import type { Card, Tx } from './types'

export type CardMatch = { k: 'own' | 'item' | 'soma'; t: Tx } | null

/**
 * Onde cada cobrança do cartão do mês `ym` está nas despesas (porta do `monthMatch`), na ordem de `chargesAt`:
 * `own` = lançamento do próprio cartão; `item` = lançamento solto de mesmo valor; `soma` = lançamento solto igual à
 * soma de 2 a 5 cobranças restantes (±1 centavo); `null` = sem lançamento próprio.
 */
export function cardMonthMatch(cards: Card[], txs: Tx[], ym: string): CardMatch[] {
  const L = chargesAt(cards, ymi(ym))
  const res: CardMatch[] = L.map(() => null)
  const pool = txs.filter((t) => !t.h && t.t === 'D' && t.ps !== 'cancel' && t.d.startsWith(ym))
  const used = new Set<string>()
  L.forEach((z, i) => {
    const o = pool.find((t) => t.p === z.p.id)
    if (o) { res[i] = { k: 'own', t: o }; used.add(o.id) }
  })
  L.forEach((z, i) => {
    if (res[i]) return
    const m = pool.find((t) => !used.has(t.id) && !t.p && t.v === z.p.v)
    if (m) { res[i] = { k: 'item', t: m }; used.add(m.id) }
  })
  pool.filter((t) => !used.has(t.id) && !t.p).sort((a, b) => b.v - a.v).forEach((t) => {
    const rest = L.map((_, i) => i).filter((i) => !res[i])
    const n = rest.length
    if (n < 2 || n > 16) return
    let found: number[] | null = null
    for (let mask = 1; mask < 1 << n && !found; mask++) {
      const sel = rest.filter((_, j) => (mask >> j) & 1)
      if (sel.length < 2 || sel.length > 5) continue
      if (Math.abs(sel.reduce((s, i) => s + L[i].p.v, 0) - t.v) <= 1) found = sel
    }
    if (found) { for (const i of found) res[i] = { k: 'soma', t }; used.add(t.id) }
  })
  return res
}
