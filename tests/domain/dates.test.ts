import { test, expect } from 'vitest'
import fs from 'node:fs'
import { holidays, nominalDate, effectiveDate, isBusinessDay, addDays, monthsDiff, easter } from '@/domain/dates'

const golden = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-golden.json', 'utf8'))
const noHol = { off: {}, extra: [] }

test('holidays(y) igual ao golden para 2024–2030', () => {
  for (const y of [2024, 2025, 2026, 2027, 2028, 2029, 2030]) {
    expect(holidays(y)).toEqual(golden.holidays[String(y)])
  }
})
test('easter(2026) é 2026-04-05', () => {
  expect(easter(2026)).toBe('2026-04-05')
})
test('nominalDate usa o último dia do mês quando o dia não existe', () => {
  expect(nominalDate('2026-02', 31)).toBe('2026-02-28')
  expect(nominalDate('2028-02', 31)).toBe('2028-02-29')
  expect(nominalDate('2026-04', 15)).toBe('2026-04-15')
})
test('effectiveDate em sábado: next cai na segunda, prev na sexta, keep fica', () => {
  expect(effectiveDate('2026-12-12', 'next', noHol)).toBe('2026-12-14')
  expect(effectiveDate('2026-12-12', 'prev', noHol)).toBe('2026-12-11')
  expect(effectiveDate('2026-12-12', 'keep', noHol)).toBe('2026-12-12')
})
test('effectiveDate pula feriado (Natal 2026 é sexta)', () => {
  expect(isBusinessDay('2026-12-25', noHol)).toBe(false)
  expect(effectiveDate('2026-12-25', 'next', noHol)).toBe('2026-12-28')
  expect(effectiveDate('2026-12-25', 'prev', noHol)).toBe('2026-12-24')
})
test('feriado extra e feriado desligado mudam o dia útil', () => {
  expect(isBusinessDay('2026-06-12', { off: {}, extra: [{ d: '2026-06-12', n: 'x' }] })).toBe(false)
  expect(isBusinessDay('2026-12-25', { off: { '2026-12-25': true }, extra: [] })).toBe(true)
})
test('addDays atravessa mês e ano', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
})
test('monthsDiff conta meses completos e nunca é negativo', () => {
  expect(monthsDiff('2025-09-30', '2026-03-29')).toBe(5)
  expect(monthsDiff('2025-09-30', '2026-03-30')).toBe(6)
  expect(monthsDiff('2026-05-01', '2026-01-01')).toBe(0)
})

import { ymi, ymf } from '@/domain/dates'
test('ymi e ymf são inversos', () => {
  expect(ymi('2026-03')).toBe(2026 * 12 + 2)
  expect(ymf(ymi('2026-03'))).toBe('2026-03')
  expect(ymf(ymi('2026-12') + 1)).toBe('2027-01')
})
