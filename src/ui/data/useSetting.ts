'use client'
import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DEFAULT_CFG } from '@/domain/config'
import { apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'

export type Setting<T> = { value: T; rev: number }
export type CfgValue = Record<string, unknown> & typeof DEFAULT_CFG

/** Lê uma configuração pública e devolve `save(value)`, que grava com a rev atual (If-Match) e atualiza o cache com a resposta. */
export function useSetting<T extends Record<string, unknown>>(key: string, defaults?: Partial<T>) {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: queryKeys.settings(key),
    queryFn: () => apiFetch<Setting<T>>(`/settings/${key}`),
    select: (d): Setting<T> => ({ ...d, value: { ...defaults, ...d.value } as T }),
  })
  const save = useCallback(
    async (value: T) => {
      const cur = qc.getQueryData<Setting<T>>(queryKeys.settings(key))
      const next = await apiFetch<Setting<T>>(`/settings/${key}`, { method: 'PUT', body: { value }, rev: cur?.rev ?? 0 })
      qc.setQueryData(queryKeys.settings(key), next)
      return next
    },
    [qc, key],
  )
  return { ...q, save }
}
