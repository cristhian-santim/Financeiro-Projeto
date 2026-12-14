import fs from 'node:fs'
import { test } from 'vitest'
import { fromLegacyState } from '@/domain/legacy'

export type Golden = {
  today: string
  holidays: Record<string, { d: string; n: string; f: number }[]>
  totals: Record<string, { D: number; R: number }>
  totalsNet: Record<string, { D: number; R: number }>
  byCategory: Record<string, Record<string, number>>
  byCategoryNet: Record<string, Record<string, number>>
  occurrences: Record<string, { key: string; v: number; nom: string; ef: string; status: string; fat: boolean }[]>
  loan: Record<string, { principal: number; balance: number }>
  receivables: Record<string, { planned: number; received: number }>
  payStat: Record<string, { dp: number; dg: number; rp: number; rg: number; late: number; rlate: number }>
  balances: Record<string, { atual: number; previsto: number }>
  fill: { added: { d: string; s: string; t: string; c: string; v: number; p: string; pe: string; fp: string; ps: string | null }[]; x: Record<string, string> }
  state: unknown
}

/** Golden do fixture sintético; ou o do backup real se GOLDEN_FILE estiver definido. */
export function loadGolden(): { g: Golden; state: ReturnType<typeof fromLegacyState> } {
  const file = process.env.GOLDEN_FILE ?? 'tests/fixtures/synthetic-golden.json'
  const g = JSON.parse(fs.readFileSync(file, 'utf8')) as Golden
  return { g, state: fromLegacyState(g.state) }
}

/** Testes que citam ids/valores do fixture sintético; ficam de fora quando GOLDEN_FILE aponta para dados reais. */
export const testSynthetic = test.skipIf(!!process.env.GOLDEN_FILE)
