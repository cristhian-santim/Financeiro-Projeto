import { toCents } from './money'
import type { State } from './types'

type Raw = Record<string, any>
const money = (o: Raw | undefined, ...keys: string[]) => {
  if (!o) return o
  for (const k of keys) if (o[k] != null) o[k] = toCents(o[k])
  return o
}
const moneyMap = (m: Raw | undefined) => {
  if (m) for (const k of Object.keys(m)) m[k] = toCents(m[k])
  return m
}

/**
 * Converte o estado do app antigo (reais, ponto flutuante) para o do domínio (centavos).
 * Campos sem significado monetário confirmado (`ref`, `ms`, `meta`, `cfg`) passam como estão.
 */
export function fromLegacyState(raw: unknown): State {
  const s: Raw = JSON.parse(JSON.stringify(raw))
  const out: Raw = { open: {}, ms: {}, ref: {}, meta: {}, cfg: {}, bud: {}, cards: [], dev: [], rb: [], log: [], loan: null, ag: null, ...s }
  out.tx.forEach((t: Raw) => money(t, 'v', 'pv'))
  out.cards.forEach((c: Raw) => {
    money(c, 'v')
    c.vh?.forEach((x: Raw) => money(x, 'v'))
  })
  out.dev.forEach((d: Raw) => money(d, 'v'))
  out.rb.forEach((r: Raw) => money(r, 'v'))
  Object.values<Raw>(out.bud).forEach(moneyMap)
  moneyMap(out.open)
  if (out.loan) {
    out.loan.aportes.forEach((x: Raw) => money(x, 'v'))
    out.loan.pag.forEach((x: Raw) => money(x, 'v'))
  }
  if (out.ag) {
    out.ag.items.forEach((i: Raw) => money(i, 'v'))
    moneyMap(out.ag.v)
    Object.values<Raw>(out.ag.st).forEach((x) => money(x, 'v'))
  }
  return out as State
}
