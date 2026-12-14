'use client'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { Budgets } from '@/domain/budget'
import { apiFetch } from '@/ui/api'
import { usePeriod } from '@/ui/period/PeriodProvider'
import { queryKeys } from '@/ui/queryKeys'
import { useCategories } from '@/ui/transactions/hooks'

export type Summary = {
  year: number
  month: number | null
  totals: { D: number; R: number }
  byCategory: { D: [string, number][]; R: [string, number][] }
  monthly: { D: number[]; R: number[] }
  matrix: { D: Record<string, number[]>; R: Record<string, number[]> }
  opening: { value: number; calculated: number; manual: boolean }
  balances: { atual: number; previsto: number }
  prev: { D: number; R: number } | null
  payStat: { dp: number; dg: number; rp: number; rg: number; late: number; rlate: number }
}

/** `GET /summary` do período atual (ano, mês 1–12, pessoa, líquido). Mantém o número anterior na tela enquanto o novo chega. */
export function useSummary(overrides: { year?: number; month?: number } = {}) {
  const p = usePeriod()
  const year = overrides.year ?? p.year
  const month = 'month' in overrides ? overrides.month! : p.month
  const params: Record<string, unknown> = { year, ...(month >= 0 ? { month: month + 1 } : {}), ...(p.person ? { person: p.person } : {}), ...(p.net ? { net: 1 } : {}) }
  return useQuery({
    queryKey: queryKeys.summary(params),
    queryFn: ({ signal }) => apiFetch<Summary>(`/summary?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

type BudgetRow = { ym: string; category: string; v: number; rev: number }
/** Orçamento inteiro como `{ym: {categoria: centavos}}` mais as linhas (com `rev`). */
export function useBudgets() {
  return useQuery({
    queryKey: queryKeys.budgets(),
    queryFn: () => apiFetch<{ items: BudgetRow[] }>('/budgets'),
    select: (d) => {
      const bud: Budgets = {}
      for (const r of d.items) (bud[r.ym] ??= {})[r.category] = r.v
      return { bud, rows: d.items }
    },
  })
}

export function useColors() {
  const cats = useCategories().data
  // memoizado: gráficos dependem desta referência; um Map novo a cada render recriaria o Chart.js sem parar
  return useMemo(() => new Map((cats ?? []).map((c) => [c.n, c.c])), [cats])
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
