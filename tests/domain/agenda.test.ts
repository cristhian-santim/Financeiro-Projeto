import { test, expect } from 'vitest'
import { loadGolden, testSynthetic } from '../helpers/golden'
import { occurrencesOf, occurrenceStatus, matchTransaction, occurrencesRange } from '@/domain/agenda'

const { g, state } = loadGolden()
const ag = state.ag!

test('occurrencesOf iguala o golden em todos os meses', () => {
  const yms = Object.keys(g.occurrences)
  expect(yms.length).toBeGreaterThan(12)
  for (const ym of yms) {
    const got = occurrencesOf(ym, ag, state.cards).map((o) => ({
      key: o.key, v: o.v, nom: o.nom, ef: o.ef, status: occurrenceStatus(o, g.today), fat: !!o.fat,
    }))
    expect(got, ym).toEqual(g.occurrences[ym])
  }
})
test('mês antes do início da agenda não tem ocorrências', () => {
  expect(occurrencesOf('2025-12', ag, state.cards)).toEqual([])
})
testSynthetic('vencimento 31 em fevereiro cai em 28 e continua cancelado', () => {
  const o = occurrencesOf('2026-02', ag, state.cards).find((x) => x.key === 'g2|2026-02')!
  expect(o.nom).toBe('2026-02-28')
  expect(occurrenceStatus(o, g.today)).toBe('cancel')
})
testSynthetic('ocorrência sem status e já vencida é late; futura é pend', () => {
  const past = occurrencesOf('2026-01', ag, state.cards).find((x) => x.key === 'g1|2026-01')!
  expect(occurrenceStatus(past, '2026-12-14')).toBe('late')
  expect(occurrenceStatus(past, '2026-01-01')).toBe('pend')
})
testSynthetic('valor sobrescrito vence o valor do item', () => {
  const o = occurrencesOf('2026-03', ag, state.cards).find((x) => x.key === 'g1|2026-03')!
  expect(o.v).toBe(510055)
})
testSynthetic('matchTransaction acha o lançamento do mês e ignora os já ligados à agenda', () => {
  const o = occurrencesOf('2026-03', ag, state.cards).find((x) => x.key === 'g1|2026-03')!
  const hit = matchTransaction(o, state.tx)
  expect(hit?.d.startsWith('2026-03')).toBe(true)
  const linked = state.tx.map((t) => (t.id === hit!.id ? { ...t, ag: 'g1|2026-03' } : t))
  expect(matchTransaction(o, linked)).toBeNull()
})
testSynthetic('fatura nunca casa com lançamento', () => {
  const f = occurrencesOf('2026-03', ag, state.cards).find((x) => x.fat)!
  expect(matchTransaction(f, state.tx)).toBeNull()
})
test('occurrencesRange concatena os meses do intervalo', () => {
  const r = occurrencesRange('2026-02', '2026-03', ag, state.cards)
  expect(r.length).toBe(occurrencesOf('2026-02', ag, state.cards).length + occurrencesOf('2026-03', ag, state.cards).length)
})
