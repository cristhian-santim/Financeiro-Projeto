import { test, expect } from 'vitest'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { receivableActive, receivablePlanned, receivableReceived } from '@/domain/receivables'
import { ymi } from '@/domain/dates'

const { g, state } = loadGolden()
const people = [...new Set(state.rb.map((r) => r.w))]

test('previsto e recebido por mês igualam o golden', () => {
  const yms = Object.keys(g.receivables)
  expect(yms.length).toBeGreaterThan(12)
  for (const ym of yms) {
    const y = +ym.slice(0, 4), m = +ym.slice(5) - 1
    const planned = people.reduce((s, w) => s + receivablePlanned(w, ymi(ym), state.rb, state.cards), 0)
    const received = people.reduce((s, w) => s + receivableReceived(w, y, m, state.tx), 0)
    expect({ planned, received }, ym).toEqual(g.receivables[ym])
  }
})
test('recebível ligado a cartão que não existe fica inativo', () => {
  const r = { id: 'x', w: 'Z', s: 's', v: 100, c: 'nao-existe' }
  expect(receivableActive(r, ymi('2026-05'), state.cards)).toBe(false)
})
testSynthetic('recebível mensal sem fim vale a partir do início e não antes', () => {
  const r = state.rb.find((x) => x.id === 'r2')!
  expect(receivableActive(r, ymi('2026-07'), state.cards)).toBe(false)
  expect(receivableActive(r, ymi('2026-08'), state.cards)).toBe(true)
  expect(receivableActive(r, ymi('2030-01'), state.cards)).toBe(true)
})
testSynthetic('recebido do ano inteiro soma todos os meses (m < 0)', () => {
  const total = receivableReceived('Glauco', 2026, -1, state.tx)
  expect(total).toBe(25000)
})
