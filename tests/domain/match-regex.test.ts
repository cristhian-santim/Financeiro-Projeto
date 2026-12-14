import { describe, expect, test } from 'vitest'
import { matchTransaction, type Occurrence } from '@/domain/agenda'
import type { Tx } from '@/domain/types'

const occ = (it: Partial<Occurrence['it']>): Occurrence => ({ key: 'g1|2026-03', it: { n: 'Aluguel', t: 'P', kw: '', ...it }, nom: '2026-03-05', ef: '2026-03-05', v: 100 }) as Occurrence
const tx = (s: string): Tx => ({ id: 'x', d: '2026-03-04', s, t: 'D', c: 'Moradia', v: 100, pe: 'Casa', fp: '' }) as Tx

describe('casamento de lançamento com item da agenda', () => {
  test('sem palavra-chave casa pelo começo do nome', () => {
    expect(matchTransaction(occ({}), [tx('Aluguel março')])?.id).toBe('x')
  })
  test('nome com caractere de regex ("Plano (saúde") não lança erro e casa pelo texto literal', () => {
    expect(() => matchTransaction(occ({ n: 'Plano (saúde' }), [tx('Plano (saúde abril')])).not.toThrow()
    expect(matchTransaction(occ({ n: 'Plano (saúde' }), [tx('Plano (saúde abril')])?.id).toBe('x')
    expect(matchTransaction(occ({ n: 'C++' }), [tx('C++ curso')])?.id).toBe('x')
  })
  test('nome que é regex válida continua valendo como regex (paridade com o app antigo)', () => {
    expect(matchTransaction(occ({ n: 'Plano (saúde)' }), [tx('Plano saúde abril')])?.id).toBe('x')
  })
  test('palavra-chave inválida já gravada não derruba: cai no nome do item', () => {
    expect(() => matchTransaction(occ({ kw: '*x' }), [tx('Aluguel')])).not.toThrow()
    expect(matchTransaction(occ({ kw: '*x' }), [tx('Aluguel')])?.id).toBe('x')
  })
  test('palavra-chave válida continua sendo regex sem diferenciar maiúsculas', () => {
    expect(matchTransaction(occ({ kw: 'alug|condomin' }), [tx('CONDOMÍNIO')])).toBeNull() // acento não casa
    expect(matchTransaction(occ({ kw: 'alug|condo' }), [tx('Condomínio')])?.id).toBe('x')
  })
})
