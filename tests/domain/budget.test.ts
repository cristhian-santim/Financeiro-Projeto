import { test, expect } from 'vitest'
import { expectedSpend, expectedForPeriod } from '@/domain/budget'

const bud = { '2025-11': { Moradia: 100000 }, '2026-02': { Moradia: 120000, Lazer: 5000 } }

test('o esperado vale para o mês e os seguintes, até mudar', () => {
  expect(expectedSpend(bud, '2026-02', 'Moradia')).toBe(120000)
  expect(expectedSpend(bud, '2026-09', 'Moradia')).toBe(120000)
  expect(expectedSpend(bud, '2026-01', 'Moradia')).toBe(100000)
  expect(expectedSpend(bud, '2025-12', 'Moradia')).toBe(100000)
})
test('sem valor antes: zero; olha no máximo 36 meses para trás', () => {
  expect(expectedSpend(bud, '2025-10', 'Moradia')).toBe(0)
  expect(expectedSpend(bud, '2026-01', 'Lazer')).toBe(0)
  expect(expectedSpend({ '2020-01': { X: 1 } }, '2022-12', 'X')).toBe(1) // 35 meses depois: ainda alcança
  expect(expectedSpend({ '2020-01': { X: 1 } }, '2023-01', 'X')).toBe(0)
})
test('ano todo soma os 12 meses', () => {
  expect(expectedForPeriod(bud, 2026, -1, 'Moradia')).toBe(100000 + 120000 * 11)
  expect(expectedForPeriod(bud, 2026, 0, 'Moradia')).toBe(100000)
})
