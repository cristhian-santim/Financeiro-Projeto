'use client'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import type { Cents } from '@/domain/money'
import { ApiError, ConflictError, apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'

export type OccStatus = 'paid' | 'pend' | 'late' | 'part' | 'cancel'
export type Occ = {
  key: string; itemId: string; n: string; t: 'P' | 'R'; c: string; pe: string | null
  v: Cents; nom: string; ef: string; status: OccStatus; fat: boolean; tx: string | null
  rev: number; pv: Cents | null; pd: string | null; match: { id: string; v: Cents } | null
}
export type AgendaItem = {
  id: string; n: string; t: 'P' | 'R'; c: string; pe?: string; v: Cents; day: number | null
  rule: 'keep' | 'prev' | 'next'; fr: 'm' | 'a' | 'p' | 'u'; s?: string; e?: string; np?: number; kw?: string; rev: number
}
export type AgendaParams = { close: number; due: number; rev: number }
export type HolidaysOut = { year: number; holidays: { d: string; n: string; f: number; off: boolean }[]; extra: { d: string; n: string; rev: number }[] }

/** Ocorrências da agenda. Sem intervalo: do início da agenda até 12 meses à frente (padrão da API). */
export function useOccurrences(range: { from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: queryKeys.occurrences(range),
    queryFn: ({ signal }) => {
      const q = new URLSearchParams()
      if (range.from) q.set('from', range.from)
      if (range.to) q.set('to', range.to)
      return apiFetch<{ items: Occ[] }>(`/agenda/occurrences${q.size ? `?${q}` : ''}`, { signal })
    },
    select: (d) => d.items,
    placeholderData: keepPreviousData,
  })
}
export const useAgendaItems = () => useQuery({ queryKey: queryKeys.agendaItems(), queryFn: () => apiFetch<{ items: AgendaItem[] }>('/agenda/items'), select: (d) => d.items })
export const useAgendaParams = () => useQuery({ queryKey: queryKeys.agendaParams(), queryFn: () => apiFetch<AgendaParams>('/agenda/params') })
export const useHolidays = (year: number) => useQuery({ queryKey: queryKeys.holidays(year), queryFn: () => apiFetch<HolidaysOut>(`/agenda/holidays?year=${year}`) })
/** Configuração (primeiro dia da semana, saldo acumulado por padrão). */
export function useCfg(): { wk0: number; accDef: boolean } {
  const { data } = useQuery({ queryKey: queryKeys.settings('cfg'), queryFn: () => apiFetch<{ value: { wk0?: number; accDef?: boolean }; rev: number }>('/settings/cfg') })
  return { wk0: data?.value.wk0 ?? 1, accDef: !!data?.value.accDef }
}

/** Escrita da agenda: invalida agenda, lançamentos, resumo e a receber; erro vira aviso (conflito recarrega). */
export function useAgendaWrite() {
  const qc = useQueryClient()
  const { toast } = useToast()
  const refresh = useCallback(
    () => Promise.all([queryKeys.all.agenda, queryKeys.all.transactions, queryKeys.all.summary, queryKeys.all.receivables].map((k) => qc.invalidateQueries({ queryKey: k }))),
    [qc],
  )
  /** Roda `fn`; devolve o resultado, ou `null` depois de avisar o erro. */
  return useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | null> => {
      try {
        const r = await fn()
        await refresh()
        if (ok) toast(ok)
        return r
      } catch (e) {
        toast(e instanceof ConflictError ? 'Isto foi alterado em outro lugar. Atualizei a tela; tente de novo.' : e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.')
        void refresh()
        return null
      }
    },
    [refresh, toast],
  )
}
