import { test, expect } from 'vitest'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { materializeCharges, installmentDate, cardTarget } from '@/domain/cards'
import { ymi } from '@/domain/dates'

const { g, state } = loadGolden()
let n = 0
const newId = () => 'n' + ++n

test('materializeCharges gera os mesmos lançamentos e o mesmo marcador x que o fill() do app antigo', () => {
  const r = materializeCharges(state.cards, state.ag, g.today, newId)
  expect(r.added.map(({ id, ...t }) => ({ d: t.d, s: t.s, t: t.t, c: t.c, v: t.v, p: t.p, pe: t.pe, fp: t.fp, ps: t.ps ?? null }))).toEqual(g.fill.added)
  expect(r.x).toEqual(g.fill.x)
})
test('rodar de novo com o marcador x atualizado não gera nada', () => {
  const first = materializeCharges(state.cards, state.ag, g.today, newId)
  const cards = state.cards.map((c) => ({ ...c, x: first.x[c.id] }))
  expect(materializeCharges(cards, state.ag, g.today, newId).added).toEqual([])
})
testSynthetic('parcela futura nasce pendente e a passada nasce paga; descrição com (k/n)', () => {
  const r = materializeCharges(state.cards, state.ag, g.today, newId)
  const gel = r.added.filter((t) => t.p === 'c2')
  expect(gel).toHaveLength(10)
  expect(gel[0]).toMatchObject({ s: 'Geladeira (1/10)', d: '2026-01-15', fp: 'crédito', pe: 'Casa', t: 'D', v: 33333 })
  expect(gel[0].ps).toBeUndefined()
  expect(gel[9]).toMatchObject({ s: 'Geladeira (10/10)', d: '2026-10-15' })
})
testSynthetic('mensalidade (m) vai até 12 meses à frente e usa o nome sem (k/n)', () => {
  const r = materializeCharges(state.cards, state.ag, g.today, newId)
  const net = r.added.filter((t) => t.p === 'c1')
  expect(net[0].s).toBe('Netflix')
  expect(net[net.length - 1].d).toBe('2027-12-10')
  expect(r.x.c1).toBe('2027-12')
})
test('cardTarget: parcelado termina na última parcela; mensal limita a 12 meses ou ao fim (e)', () => {
  const base = { id: 'x', s: 's', v: 1, c: 'c', d: '2026-03-10' }
  expect(cardTarget({ ...base, n: 5 }, ymi('2026-12'))).toBe(ymi('2026-07'))
  expect(cardTarget({ ...base, n: 0, m: true }, ymi('2026-12'))).toBe(ymi('2027-12'))
  expect(cardTarget({ ...base, n: 0, m: true, e: '2027-02' }, ymi('2026-12'))).toBe(ymi('2027-02'))
})
test('installmentDate usa o último dia do mês quando o dia não existe', () => {
  expect(installmentDate({ id: 'x', s: '', v: 1, n: 3, c: '', d: '2026-01-31' }, 1)).toBe('2026-02-28')
  expect(installmentDate({ id: 'x', s: '', v: 1, n: 3, c: '', d: '2026-01-31' }, 2)).toBe('2026-03-31')
})
