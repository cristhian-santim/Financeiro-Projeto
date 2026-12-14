import type { Cents } from './money'

/** Orçamento: `{ 'AAAA-MM': { categoria: centavos } }`. */
export type Budgets = Record<string, Record<string, Cents>>

/** Esperado de uma categoria num mês (`expd`): o último valor definido até ali, olhando até 36 meses para trás. */
export function expectedSpend(bud: Budgets, ym: string, category: string): Cents {
  let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1
  for (let i = 0; i < 36; i++) {
    const b = bud[`${y}-${String(m + 1).padStart(2, '0')}`]
    if (b && category in b) return b[category]
    if (--m < 0) { m = 11; y-- }
  }
  return 0
}

/** Esperado do período (`expP`): de um mês (`month` 0–11) ou do ano todo (`month` = -1, soma dos 12 meses). */
export function expectedForPeriod(bud: Budgets, year: number, month: number, category: string): Cents {
  const one = (m: number) => expectedSpend(bud, `${year}-${String(m + 1).padStart(2, '0')}`, category)
  return month < 0 ? Array.from({ length: 12 }, (_, i) => one(i)).reduce((s, v) => s + v, 0) : one(month)
}
