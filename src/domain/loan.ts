import type { Cents } from './money'
import { monthsDiff } from './dates'
import type { Loan } from './types'

export type LoanPosition = { principal: Cents; balance: Cents }

/**
 * Posição do empréstimo em `ref` (AAAA-MM-DD): principal (aportes − pagamentos) e saldo com juros
 * compostos mensais. Pagamentos pendentes não contam.
 *
 * Os juros são calculados em reais, em ponto flutuante, exatamente como o app antigo, e arredondados
 * a centavos uma única vez no fim. Em empates de meio centavo (ex.: 27.413 × 1,005) é a representação
 * em ponto flutuante que decide o lado; calcular em centavos inteiros daria 1 centavo a menos.
 */
export function loanAt(loan: Loan, ref: string): LoanPosition {
  const i = loan.rate / 100
  let principal = 0
  let balance = 0
  for (const x of loan.aportes) {
    if (x.d <= ref) {
      principal += x.v / 100
      balance += (x.v / 100) * Math.pow(1 + i, monthsDiff(x.d, ref))
    }
  }
  for (const x of loan.pag) {
    if (x.ps !== 'pend' && x.d <= ref) {
      principal -= x.v / 100
      balance -= (x.v / 100) * Math.pow(1 + i, monthsDiff(x.d, ref))
    }
  }
  return { principal: Math.round(principal * 100), balance: Math.round(balance * 100) }
}
