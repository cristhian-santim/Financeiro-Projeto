import type { Cents } from './money'
import { effectiveDate, nominalDate, ymf, ymi } from './dates'
import { chargesAt } from './cards'
import type { AgendaItem, AgendaState, Card, OccStatus, Tx } from './types'

export type Occurrence = {
  key: string
  it: AgendaItem
  nom: string
  ef: string
  v: Cents
  st?: OccStatus
  fat?: 1
  list?: { p: Card; k: number }[]
}
export type OccurrenceState = 'paid' | 'pend' | 'late' | 'part' | 'cancel'

const FATURA: AgendaItem = { id: 'fatura', n: 'Fatura do cartão', t: 'P', c: 'Cartão', rule: 'next', v: 0, day: null, fr: 'm' }

/** Ocorrências do mês `ym` (itens da agenda + fatura do cartão). */
export function occurrencesOf(ym: string, A: AgendaState | null, cards: Card[]): Occurrence[] {
  const out: Occurrence[] = []
  if (!A || ym < A.start) return out
  for (const it of A.items) {
    if (it.day == null || it.off) continue
    const s = it.s || A.start
    let on: boolean
    if (it.fr === 'm') on = ym >= s && (!it.e || ym <= it.e)
    else if (it.fr === 'a') on = ym.slice(5) === (it.mo || s.slice(5)) && ym >= s && (!it.e || ym <= it.e)
    else if (it.fr === 'p') {
      const k = ymi(ym) - ymi(s)
      on = k >= 0 && k < (it.np || 1)
    } else on = ym === s
    if (!on) continue
    const nom = nominalDate(ym, it.day)
    const key = `${it.id}|${ym}`
    out.push({ key, it, nom, ef: effectiveDate(nom, it.rule, A.hol), v: A.v[key] != null ? A.v[key] : it.v, st: A.st[key] })
  }
  const key = `fatura|${ym}`
  const list = chargesAt(cards, ymi(ym))
  const tot = list.reduce((s, z) => s + z.p.v, 0)
  if (tot > 0 || A.st[key]) {
    const nom = nominalDate(ym, A.par.due)
    out.push({ key, fat: 1, it: FATURA, nom, ef: effectiveDate(nom, 'next', A.hol), v: A.st[key]?.v != null ? A.st[key].v! : tot, list, st: A.st[key] })
  }
  return out
}

export function occurrencesRange(from: string, to: string, A: AgendaState | null, cards: Card[]): Occurrence[] {
  const out: Occurrence[] = []
  for (let i = ymi(from); i <= ymi(to); i++) {
    out.push(...occurrencesOf(ymf(i), A, cards))
  }
  return out
}

export const occurrenceStatus = (o: Occurrence, today: string): OccurrenceState =>
  o.st ? o.st.s : o.ef < today ? 'late' : 'pend'

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Regex que casa um lançamento com o item: a palavra-chave (regex do usuário) ou o começo do nome. Uma palavra-chave
 * inválida já gravada, ou um nome com "(" solto, não pode derrubar o resumo e a agenda: cai no nome, como texto literal.
 */
export function itemRegex(kw: string | undefined, name: string): RegExp {
  if (kw) {
    try { return new RegExp(kw, 'i') } catch { /* cai no nome */ }
  }
  // o app antigo usava o nome como regex; só quando ela é inválida o nome passa a valer como texto literal
  try { return new RegExp('^' + name, 'i') } catch { return new RegExp('^' + escapeRe(name), 'i') }
}

/** Lançamento do mês que "casa" com a ocorrência (por palavra-chave) e ainda não está ligado à agenda. */
export function matchTransaction(o: Occurrence, txs: Tx[]): Tx | null {
  if (o.fat) return null
  const ym = o.key.split('|')[1]
  const re = itemRegex(o.it.kw, o.it.n)
  const t = o.it.t === 'R' ? 'R' : 'D'
  return txs.find((x) => !x.h && !x.ag && x.t === t && x.d.startsWith(ym) && re.test(x.s)) ?? null
}
