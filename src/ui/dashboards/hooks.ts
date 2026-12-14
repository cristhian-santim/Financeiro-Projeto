'use client'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { Budgets } from '@/domain/budget'
import { apiFetch } from '@/ui/api'
import { useMonth, useNet, usePerson, useYear } from '@/ui/period/PeriodProvider'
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

/** `GET /summary` de um ano e mês (0–11, ou -1 para o ano todo) explícitos; a pessoa e o "líquido" vêm do período. Mantém o número anterior na tela enquanto o novo chega. */
export function useSummaryFor(year: number, month: number) {
  const person = usePerson(), net = useNet()
  const params: Record<string, unknown> = { year, ...(month >= 0 ? { month: month + 1 } : {}), ...(person ? { person } : {}), ...(net ? { net: 1 } : {}) }
  return useQuery({
    queryKey: queryKeys.summary(params),
    queryFn: ({ signal }) => apiFetch<Summary>(`/summary?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

/** O resumo do período em exibição (ano e mês da barra superior). */
export const useSummary = () => useSummaryFor(useYear(), useMonth())

/** O resumo do ano todo do período em exibição: não relê o mês, então não renderiza quando só o mês muda. */
export const useYearSummary = () => useSummaryFor(useYear(), -1)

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
