import { test, expect } from 'vitest'
import { cardMonthMatch } from '@/domain/cardmatch'

const card = (id: string, v: number, extra: object = {}) => ({ id, s: id, v, n: 1, d: '2026-03-20', c: 'x', m: false, x: '', ...extra }) as any
const tx = (id: string, v: number, extra: object = {}) => ({ id, d: '2026-03-20', s: id, t: 'D', c: 'x', v, ...extra }) as any

test('lançamento do próprio cartão (p = id da compra) vem primeiro', () => {
  const r = cardMonthMatch([card('c1', 5000)], [tx('t1', 5000, { p: 'c1' }), tx('t2', 5000)], '2026-03')
  expect(r).toEqual([{ k: 'own', t: expect.objectContaining({ id: 't1' }) }])
})

test('sem lançamento próprio, um lançamento solto de mesmo valor já conta a cobrança ("item")', () => {
  const r = cardMonthMatch([card('c1', 5000)], [tx('t2', 5000)], '2026-03')
  expect(r).toEqual([{ k: 'item', t: expect.objectContaining({ id: 't2' }) }])
})

test('um lançamento solto que é a soma de 2 a 5 cobranças fecha todas ("soma"), tolerando 1 centavo', () => {
  const r = cardMonthMatch([card('c1', 3000), card('c2', 4500), card('c3', 999)], [tx('fat', 7501)], '2026-03')
  expect(r.map((x) => x?.k ?? null)).toEqual(['soma', 'soma', null])
  expect(r[0]!.t.id).toBe('fat')
})

test('sem correspondência: null; cancelado, oculto, receita, de outro mês e de cartão já usado não casam', () => {
  const r = cardMonthMatch(
    [card('c1', 5000)],
    [tx('a', 5000, { ps: 'cancel' }), tx('b', 5000, { h: 1 }), tx('c', 5000, { t: 'R' }), tx('d', 5000, { d: '2026-04-02' })],
    '2026-03',
  )
  expect(r).toEqual([null])
  const two = cardMonthMatch([card('c1', 5000), card('c2', 5000)], [tx('t1', 5000)], '2026-03')
  expect(two.map((x) => x?.k ?? null)).toEqual(['item', null]) // o mesmo lançamento não cobre duas compras
})

test('compra fora do mês não aparece na lista (usa as cobranças do mês)', () => {
  expect(cardMonthMatch([card('c1', 5000, { d: '2026-05-20' })], [], '2026-03')).toEqual([])
})
