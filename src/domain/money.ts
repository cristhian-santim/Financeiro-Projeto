/** Dinheiro em centavos inteiros. O app antigo guardava reais em ponto flutuante. */
export type Cents = number

export const toCents = (reais: number): Cents => Math.round(reais * 100)

export const fromCents = (c: Cents): number => c / 100

/** Igual ao `f()` do app antigo: pt-BR, BRL. */
export const formatBRL = (c: Cents): string =>
  fromCents(c || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * Texto digitado → centavos, como o `num()` do app antigo: com vírgula, o ponto é milhar ("1.234,56");
 * sem vírgula, o ponto é decimal ("12.5"). Aceita o prefixo "R$". Vazio ou ilegível → `null`.
 */
export function parseMoney(text: string): Cents | null {
  const s = String(text).replace(/R\$/gi, '').trim()
  const n = s.includes(',') ? parseFloat(s.replace(/\./g, '').replace(',', '.')) : parseFloat(s)
  return Number.isFinite(n) ? toCents(n) : null
}
