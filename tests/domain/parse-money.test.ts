import { describe, test, expect } from 'vitest'
import { parseMoney } from '@/domain/money'

describe('parseMoney (o num() do app antigo, em centavos)', () => {
  test.each([
    ['12,50', 1250], ['1.234,56', 123456], ['0,1', 10], ['0,07', 7], ['285', 28500], ['12.5', 1250], ['  45,9  ', 4590],
    ['0', 0], ['1.000,00', 100000], ['R$ 12,50', 1250], ['0,29', 29], ['4,35', 435], ['1,005', 100],
  ])('%s → %s', (s, c) => expect(parseMoney(s)).toBe(c))
  test.each([[''], ['   '], ['abc'], ['R$'], [','], ['-']])('%j → null', (s) => expect(parseMoney(s)).toBeNull())
  test('negativo vale o número (quem chama rejeita com "maior que zero")', () => expect(parseMoney('-5,00')).toBe(-500))
})
