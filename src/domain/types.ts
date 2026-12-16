import type { Cents } from './money'
import type { HolidayConfig, Rule } from './dates'

/** Tipos espelham o `S` do app antigo, com dinheiro em centavos. */
export type TxType = 'R' | 'D'
export type PayState = 'paid' | 'pend' | 'part' | 'cancel'

export type Tx = {
  id: string
  d: string
  s: string
  t: TxType
  c: string
  v: Cents
  pe?: string
  fp?: string
  h?: boolean
  ps?: PayState
  pv?: Cents
  pd?: string
  rw?: string
  ag?: string
  nt?: string
  sd?: boolean
  it?: string
  dv?: unknown
  hc?: string
  p?: string
}

export type Category = { n: string; t: TxType; g: string; c: string }

export type Card = {
  id: string
  s: string
  v: Cents
  n: number
  d: string
  c: string
  m?: boolean
  e?: string
  x?: string
  pe?: string
  vh?: { m: string; v: Cents }[]
  /** Cartão (conta) da compra; ausente = cartão principal. */
  cc?: string
  /** Data original da compra (a 1ª cobrança `d` cai na fatura conforme o fechamento do cartão). */
  pd0?: string
}

export type AgendaItem = {
  id: string
  n: string
  t: 'P' | 'R'
  c: string
  pe?: string
  v: Cents
  day: number | null
  rule: Rule
  fr: 'm' | 'a' | 'p' | 'u'
  s?: string
  e?: string
  mo?: string
  np?: number
  kw?: string
  rw?: string
  off?: boolean
}

export type OccStatus = { s: PayState; v?: Cents; [k: string]: unknown }

export type AgendaState = {
  start: string
  items: AgendaItem[]
  st: Record<string, OccStatus>
  v: Record<string, Cents>
  par: { close: number; due: number }
  hol: HolidayConfig
}

export type Loan = {
  rate: number
  aportes: { id: string; d: string; v: Cents; s: string }[]
  pag: { id: string; d: string; v: Cents; s: string; ps?: PayState }[]
}

export type Receivable = { id: string; w: string; s: string; v: Cents; c?: string; m?: boolean; d?: string; e?: string; n?: number; k?: string }

export type Dev = { id: string; w: string; d: string; t: 'e' | 'p'; v: Cents; s: string; ps?: PayState }

/** Estado completo (o `S` do app antigo), com dinheiro em centavos. */
export type State = {
  cats: Category[]
  tx: Tx[]
  bud: Record<string, Record<string, Cents>>
  cards: Card[]
  dev: Dev[]
  open: Record<string, Cents>
  ms: Record<string, string>
  ref: Record<string, unknown>
  meta: Record<string, unknown>
  cfg: Record<string, unknown>
  loan: Loan | null
  rb: Receivable[]
  ag: AgendaState | null
  log: unknown[]
}
