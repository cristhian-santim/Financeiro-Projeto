import { test, expect, describe } from 'vitest'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { sumBy, monthlyTotals, byCategory, netAdjust, payStats, balances } from '@/domain/aggregates'
import { txStatus, paidAmount } from '@/domain/status'
import type { Tx } from '@/domain/types'

const { g, state } = loadGolden()
const period = (prefix: string, net: boolean): Tx[] => {
  const a = state.tx.filter((t) => !t.h && t.ps !== 'cancel' && t.d.startsWith(prefix))
  return net ? netAdjust(a, state.rb) : a
}
const asRecord = (a: Tx[]) => {
  const o: Record<string, number> = {}
  for (const type of ['D', 'R'] as const) for (const [n, v] of byCategory(a, type)) o[`${type}|${n}`] = v
  return o
}

test('totais e por categoria igualam o golden em todos os períodos (bruto e líquido)', () => {
  for (const [net, T, B] of [[false, g.totals, g.byCategory], [true, g.totalsNet, g.byCategoryNet]] as const) {
    const keys = Object.keys(T)
    expect(keys.length).toBeGreaterThan(12)
    for (const k of keys) {
      const a = period(k, net)
      expect({ D: sumBy(a, 'D'), R: sumBy(a, 'R') }, `${k} net=${net}`).toEqual(T[k])
      expect(asRecord(a), `${k} cat net=${net}`).toEqual(B[k])
    }
  }
})
test('monthlyTotals tem 12 posições e soma o ano', () => {
  const a = period('2026', false)
  const m = monthlyTotals(a, 'D')
  expect(m).toHaveLength(12)
  expect(m.reduce((s, x) => s + x, 0)).toBe(sumBy(a, 'D'))
})
test('byCategory ordena do maior para o menor e descarta soma zero', () => {
  const a: Tx[] = [
    { id: '1', d: '2026-01-01', s: '', t: 'D', c: 'A', v: 100 },
    { id: '2', d: '2026-01-01', s: '', t: 'D', c: 'B', v: 300 },
    { id: '3', d: '2026-01-01', s: '', t: 'D', c: 'C', v: 0 },
  ]
  expect(byCategory(a, 'D')).toEqual([['B', 300], ['A', 100]])
})
testSynthetic('netAdjust troca o recebível por despesa negativa na categoria do recebível', () => {
  const a = period('2026-02', false).filter((t) => t.rw === 'Glauco')
  const [adj] = netAdjust(a, state.rb)
  expect(adj.t).toBe('D')
  expect(adj.v).toBe(-25000)
  expect(adj.c).toBe('Empréstimo')
})
test('netAdjust usa "Outros" quando a pessoa não tem categoria', () => {
  const t: Tx = { id: 'x', d: '2026-01-01', s: '', t: 'R', c: 'Renda Extra', v: 500, rw: 'Desconhecido' }
  expect(netAdjust([t], state.rb)[0].c).toBe('Outros')
})
test('txStatus: pend vencido é late, parcial, cancelado e pago', () => {
  const base = { id: 'x', s: '', t: 'D' as const, c: 'c', v: 100 }
  expect(txStatus({ ...base, d: '2026-01-01', ps: 'pend' }, '2026-12-14')).toBe('late')
  expect(txStatus({ ...base, d: '2027-01-01', ps: 'pend' }, '2026-12-14')).toBe('pend')
  expect(txStatus({ ...base, d: '2026-01-01', ps: 'part', pv: 10 }, '2026-12-14')).toBe('part')
  expect(txStatus({ ...base, d: '2026-01-01', ps: 'cancel' }, '2026-12-14')).toBe('cancel')
  expect(txStatus({ ...base, d: '2026-01-01' }, '2026-12-14')).toBe('paid')
})
test('paidAmount: parcial é pv, cancelado e pendente são 0', () => {
  const base = { id: 'x', d: '2026-01-01', s: '', t: 'D' as const, c: 'c', v: 1000 }
  expect(paidAmount({ ...base, ps: 'part', pv: 250 })).toBe(250)
  expect(paidAmount({ ...base, ps: 'part' })).toBe(0)
  expect(paidAmount({ ...base, ps: 'cancel' })).toBe(0)
  expect(paidAmount({ ...base, ps: 'pend' })).toBe(0)
  expect(paidAmount(base)).toBe(1000)
})
test('payStats iguala o golden em todos os meses', () => {
  const yms = Object.keys(g.payStat)
  expect(yms.length).toBeGreaterThan(12)
  for (const ym of yms) {
    expect(payStats(ym, { txs: state.tx, agenda: state.ag, cards: state.cards, today: g.today }), ym).toEqual(g.payStat[ym])
  }
})
test('balances iguala o golden por ano', () => {
  for (const y of Object.keys(g.balances)) {
    expect(balances(period(y, false), state.open[y] ?? 0), y).toEqual(g.balances[y])
  }
})

import { openingBalance } from '@/domain/aggregates'
describe('openingBalance (calcOpen/openOf do app antigo)', () => {
  const t = (d: string, ty: 'R' | 'D', v: number, extra = {}) => ({ id: d + ty + v, d, s: '', t: ty, c: 'x', v, ...extra }) as any
  const txs = [t('2024-05-01', 'R', 1000), t('2024-06-01', 'D', 300), t('2025-02-01', 'R', 500), t('2025-03-01', 'D', 100, { ps: 'cancel' }), t('2025-04-01', 'D', 50, { h: true })]
  test('sem informado: soma o líquido dos anos anteriores (cancelado e oculto não contam)', () => {
    expect(openingBalance(2026, txs, {})).toBe(700 + 500)
    expect(openingBalance(2025, txs, {})).toBe(700)
  })
  test('sem lançamento antes do ano: zero', () => expect(openingBalance(2024, txs, {})).toBe(0))
  test('valor informado manda; o ano seguinte parte dele', () => {
    expect(openingBalance(2025, txs, { 2025: 9999 })).toBe(9999)
    expect(openingBalance(2026, txs, { 2025: 9999 })).toBe(9999 + 500)
  })
})
