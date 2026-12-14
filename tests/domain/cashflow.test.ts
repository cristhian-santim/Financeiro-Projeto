import { test, expect } from 'vitest'
import { cashFlow } from '@/domain/cashflow'

const tx = (d: string, t: 'R' | 'D', v: number, extra: object = {}) => ({ id: d + t + v, d, s: '', t, c: 'x', v, ...extra }) as any
const occ = (ef: string, t: 'P' | 'R', v: number, status: string, extra: object = {}) => ({ ef, t, v, status, pv: null, match: null, ...extra }) as any

test('saldo inicial = só o pago antes do mês; o pendente de antes entra no dia 1', () => {
  const r = cashFlow({
    ym: '2026-03', opening: 0,
    txs: [tx('2026-01-10', 'R', 100000), tx('2026-02-10', 'D', 30000, { ps: 'pend' }), tx('2026-02-11', 'D', 20000, { ps: 'part', pv: 5000 })],
    occs: [],
  })
  expect(r.start).toBe(100000 - 5000) // 1000,00 recebido − 50,00 pago parcial
  expect(r.series[0]).toBe(95000 - 30000 - (20000 - 5000)) // dia 1 absorve o que ficou em aberto
  expect(r.series).toHaveLength(31)
})

test('com saldo acumulado entra a abertura do ano; sem ele, zero', () => {
  const a = cashFlow({ ym: '2026-02', opening: 7000, txs: [], occs: [] })
  expect(a.start).toBe(7000)
  expect(a.series.every((v) => v === 7000)).toBe(true)
  expect(a.series).toHaveLength(28)
  expect(cashFlow({ ym: '2026-02', opening: 0, txs: [], occs: [] }).start).toBe(0)
})

test('lançamentos do mês entram pelo dia; cancelado e oculto não contam', () => {
  const r = cashFlow({ ym: '2026-03', opening: 0, txs: [tx('2026-03-05', 'R', 10000), tx('2026-03-05', 'D', 99, { ps: 'cancel' }), tx('2026-03-06', 'D', 99, { h: 1 }), tx('2026-03-10', 'D', 4000)], occs: [] })
  expect(r.series[3]).toBe(0)
  expect(r.series[4]).toBe(10000)
  expect(r.series[8]).toBe(10000)
  expect(r.series[9]).toBe(6000)
})

test('vencimento pendente pela data efetiva; já com lançamento, pago ou cancelado não conta de novo; parcial só o que falta', () => {
  const r = cashFlow({
    ym: '2026-03', opening: 0, txs: [],
    occs: [
      occ('2026-03-10', 'P', 5000, 'pend'),
      occ('2026-03-10', 'P', 7000, 'pend', { match: { id: 'x', v: 7000 } }),
      occ('2026-03-11', 'P', 9000, 'paid', { pv: 9000 }),
      occ('2026-03-12', 'P', 1000, 'cancel'),
      occ('2026-03-15', 'R', 20000, 'part', { pv: 8000 }),
      occ('2026-04-01', 'P', 123, 'pend'),
    ],
  })
  expect(r.series[9]).toBe(-5000)
  expect(r.series[10]).toBe(-5000)
  expect(r.series[14]).toBe(-5000 + 12000)
  expect(r.series[30]).toBe(7000)
})

test('avisa o primeiro dia em que o saldo previsto fica negativo', () => {
  const r = cashFlow({ ym: '2026-03', opening: 1000, txs: [tx('2026-03-04', 'D', 1500)], occs: [] })
  expect(r.firstNegativeDay).toBe(4)
  expect(cashFlow({ ym: '2026-03', opening: 1000, txs: [], occs: [] }).firstNegativeDay).toBeNull()
})
