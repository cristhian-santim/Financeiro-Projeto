import { test, expect } from 'vitest'
import { toCents, fromCents, formatBRL } from '@/domain/money'

test('toCents arredonda como o app antigo (0,1 + 0,2 vira 30)', () => {
  expect(toCents(0.1 + 0.2)).toBe(30)
})
test('toCents(285) é 28500 e 250 + 35 somam 28500', () => {
  expect(toCents(285)).toBe(28500)
  expect(toCents(250) + toCents(35)).toBe(28500)
})
test('fromCents devolve reais com duas casas', () => {
  expect(fromCents(123456)).toBe(1234.56)
})
test('formatBRL formata como o app antigo (pt-BR, BRL)', () => {
  expect(formatBRL(123456).replace(/ /g, ' ')).toBe('R$ 1.234,56')
  expect(formatBRL(-1000).replace(/ /g, ' ')).toBe('-R$ 10,00')
})
