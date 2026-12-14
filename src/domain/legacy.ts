import { fromCents, toCents } from './money'
import type { State } from './types'

type Raw = Record<string, any>

const money = (o: Raw | undefined, f: (x: number) => number, ...keys: string[]) => {
  if (o) for (const k of keys) if (o[k] != null) o[k] = f(o[k])
}
const moneyMap = (m: Raw | undefined, f: (x: number) => number) => {
  if (m) for (const k of Object.keys(m)) m[k] = f(m[k])
}

/** Aplica `f` a todo campo monetário do estado (no lugar). `ref`, `ms`, `meta` e `cfg` não são tocados. */
function mapMoney(s: Raw, f: (x: number) => number): Raw {
  s.tx.forEach((t: Raw) => money(t, f, 'v', 'pv'))
  s.cards.forEach((c: Raw) => {
    money(c, f, 'v')
    c.vh?.forEach((x: Raw) => money(x, f, 'v'))
  })
  s.dev.forEach((d: Raw) => money(d, f, 'v'))
  s.rb.forEach((r: Raw) => money(r, f, 'v'))
  Object.values<Raw>(s.bud).forEach((m) => moneyMap(m, f))
  moneyMap(s.open, f)
  if (s.loan) {
    s.loan.aportes.forEach((x: Raw) => money(x, f, 'v'))
    s.loan.pag.forEach((x: Raw) => money(x, f, 'v'))
  }
  if (s.ag) {
    s.ag.items.forEach((i: Raw) => money(i, f, 'v'))
    moneyMap(s.ag.v, f)
    Object.values<Raw>(s.ag.st).forEach((x) => money(x, f, 'v'))
  }
  return s
}

const DEFAULTS = { open: {}, ms: {}, ref: {}, meta: {}, cfg: {}, bud: {}, cards: [], dev: [], rb: [], log: [], loan: null, ag: null }

/** Estado do app antigo (reais, ponto flutuante) → domínio (centavos). */
export function fromLegacyState(raw: unknown): State {
  const s: Raw = JSON.parse(JSON.stringify(raw))
  return mapMoney({ ...DEFAULTS, ...s }, toCents) as State
}

/** Um lançamento em centavos → o do app antigo (reais). Para exportar em fluxo, sem montar o estado inteiro. */
export function txToLegacy<T extends Raw>(t: T): Raw {
  const o: Raw = { ...t }
  money(o, fromCents, 'v', 'pv')
  return o
}

/** Domínio (centavos) → formato do app antigo (reais), o mesmo do backup em JSON. */
export function toLegacyState(state: State): Record<string, any> {
  return mapMoney(JSON.parse(JSON.stringify(state)), fromCents)
}
