/** Dinheiro em centavos inteiros. O app antigo guardava reais em ponto flutuante. */
export type Cents = number

export const toCents = (reais: number): Cents => Math.round(reais * 100)

export const fromCents = (c: Cents): number => c / 100

/** Igual ao `f()` do app antigo: pt-BR, BRL. */
export const formatBRL = (c: Cents): string =>
  fromCents(c || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
