import { test, expect } from 'vitest'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { loanAt } from '@/domain/loan'

const { g, state } = loadGolden()
const loan = state.loan!

test('loanAt iguala o golden em todas as datas', () => {
  const dates = Object.keys(g.loan)
  expect(dates.length).toBeGreaterThan(20)
  for (const d of dates) expect(loanAt(loan, d), d).toEqual(g.loan[d])
})
test('antes do primeiro aporte o saldo é zero', () => {
  expect(loanAt(loan, '2025-09-01')).toEqual({ principal: 0, balance: 0 })
})
testSynthetic('pagamento pendente não entra no saldo', () => {
  expect(loanAt(loan, '2026-12-19')).toEqual(loanAt(loan, '2026-12-20'))
  expect(loanAt(loan, '2026-12-20').principal).toBe(2741300 + 434908 - 100001)
})
testSynthetic('aporte na data de referência já conta', () => {
  expect(loanAt(loan, '2025-09-30').principal).toBe(2741300)
})

test('empate de meio centavo segue o arredondamento do app antigo (27.413 × 1,005)', () => {
  const l = { rate: 0.5, aportes: [{ id: 'a', d: '2025-10-01', v: 2741300, s: '' }], pag: [] }
  expect(loanAt(l, '2025-11-01').balance).toBe(2755007)
})
