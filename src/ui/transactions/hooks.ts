'use client'
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo } from 'react'
import type { Tx } from '@/domain/types'
import { ApiError, CONFLICT_MESSAGE, ConflictError, apiFetch } from '@/ui/api'
import { periodRange } from '@/ui/period/range'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { formatBRL } from '@/domain/money'

/** Lançamento como a API devolve: o objeto do domínio + `rev` (para If-Match). */
export type TxRow = Tx & { rev: number }
export type CategoryRow = { id: number; n: string; t: 'R' | 'D'; g: string; c: string; rev: number; count: number; total: number }

export type TxFilters = {
  type: '' | 'D' | 'R'
  category: string
  status: '' | 'pend' | 'paid' | 'late'
  q: string
  hidden: boolean
}
export const NO_FILTERS: TxFilters = { type: '', category: '', status: '', q: '', hidden: false }
export const hasFilters = (f: TxFilters) => !!(f.type || f.category || f.status || f.q || f.hidden)

const PAGE = 500

/** Parâmetros da API para período + pessoa + filtros ("Pendentes" do app antigo = pendente, parcial e atrasado → `open`). */
export function txParams(year: number, month: number, person: string, f: TxFilters): Record<string, string> {
  const { from, to } = periodRange(year, month)
  const p: Record<string, string> = { from, to, limit: String(PAGE) }
  if (person) p.person = person
  if (f.type) p.type = f.type
  if (f.category) p.category = f.category
  if (f.status) p.status = f.status === 'pend' ? 'open' : f.status
  if (f.q.trim()) p.q = f.q.trim()
  if (f.hidden) p.hidden = '1'
  return p
}

type Page = { items: TxRow[]; nextCursor: string | null }

/** Todos os lançamentos do filtro (busca as páginas em sequência; a tela é virtualizada, então não há corte). */
export function useTransactions(year: number, month: number, person: string, f: TxFilters) {
  return useTransactionsQuery(txParams(year, month, person, f))
}

/** Mesma busca paginada, com os parâmetros da API já montados (a Revisão usa "do mês atual em diante"). */
export function useTransactionsQuery(params: Record<string, string>) {
  const q = useInfiniteQuery({
    queryKey: queryKeys.transactions(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const qs = new URLSearchParams(params)
      if (pageParam) qs.set('cursor', pageParam)
      return apiFetch<Page>(`/transactions?${qs}`, { signal })
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // ao trocar de filtro/período, mantém a lista anterior na tela até a nova chegar (sem piscar "Carregando…")
    placeholderData: keepPreviousData,
  })
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q
  const pages = q.data?.pages.length ?? 0
  // `pages` na lista: se uma página chega tão rápido que `isFetchingNextPage` nunca aparece como verdadeiro, o efeito ainda reage à página nova
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, pages])
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  return {
    items,
    /** Primeira carga ainda não chegou. */
    loading: q.isPending,
    /** A lista na tela é a do filtro anterior; a nova ainda está chegando. */
    stale: q.isPlaceholderData,
    /** Ainda buscando páginas seguintes (totais parciais). */
    loadingMore: !!hasNextPage || isFetchingNextPage,
    error: q.error as Error | null,
    refetch: q.refetch,
  }
}

export function useCategories() {
  return useQuery({ queryKey: queryKeys.categories(), queryFn: () => apiFetch<{ items: CategoryRow[] }>('/categories'), select: (d) => d.items })
}

type TxPages = InfiniteData<{ items: TxRow[]; nextCursor: string | null }>

/**
 * Aplica `patch` ao lançamento `id` em todas as listas em cache (atualização otimista) e devolve a função que desfaz.
 * `null` no patch apaga o campo, como a API (que não devolve campo vazio).
 */
export function patchCachedTx(qc: QueryClient, id: string, patch: Record<string, unknown>): () => void {
  const before = qc.getQueriesData<TxPages>({ queryKey: queryKeys.all.transactions })
  const apply = (row: TxRow): TxRow => {
    const next: Record<string, unknown> = { ...row, ...patch }
    for (const k of Object.keys(patch)) if (patch[k] === null) delete next[k]
    return next as unknown as TxRow
  }
  qc.setQueriesData<TxPages>({ queryKey: queryKeys.all.transactions }, (old) =>
    old?.pages ? { ...old, pages: old.pages.map((pg) => (pg.items.some((t) => t.id === id) ? { ...pg, items: pg.items.map((t) => (t.id === id ? apply(t) : t)) } : pg)) } : old,
  )
  return () => { for (const [key, data] of before) qc.setQueryData(key, data) }
}

type NewTx = Partial<Omit<TxRow, 'rev'>> & Pick<Tx, 'd' | 'c' | 't' | 'v'>
const strip = ({ rev: _r, ...t }: TxRow): Omit<TxRow, 'rev'> => t

/** Mutações de lançamento: invalidam `transactions`, `summary`, `agenda` e `receivables`; conflito (409) avisa e recarrega. */
export function useTxActions(today: string) {
  const qc = useQueryClient()
  const { toast } = useToast()

  const refresh = useCallback(
    () => Promise.all([queryKeys.all.transactions, queryKeys.all.summary, queryKeys.all.agenda, queryKeys.all.receivables].map((k) => qc.invalidateQueries({ queryKey: k }))),
    [qc],
  )
  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ConflictError) toast(CONFLICT_MESSAGE)
      else toast(e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.')
      void refresh()
    },
    [toast, refresh],
  )

  const create = useCallback(
    async (input: NewTx): Promise<TxRow | null> => {
      try {
        const r = await apiFetch<TxRow>('/transactions', { method: 'POST', body: input })
        await refresh()
        return r
      } catch (e) { fail(e); return null }
    },
    [refresh, fail],
  )

  /** Despesa no crédito: vira uma compra no cartão (1 parcela), que gera o lançamento na data de vencimento da fatura. */
  const createOnCard = useCallback(
    async (input: Record<string, unknown>): Promise<{ d: string } | null> => {
      try {
        const r = await apiFetch<{ card: { d: string } }>('/cards', { method: 'POST', body: input })
        await Promise.all([refresh(), qc.invalidateQueries({ queryKey: queryKeys.all.cards })])
        return r.card
      } catch (e) { fail(e); return null }
    },
    [qc, refresh, fail],
  )

  /** Altera um lançamento. A lista já mostra o novo valor enquanto a API responde; se falhar, o valor antigo volta. */
  const update = useCallback(
    async (row: TxRow, patch: Record<string, unknown>): Promise<TxRow | null> => {
      await qc.cancelQueries({ queryKey: queryKeys.all.transactions }) // uma busca em voo sobrescreveria o valor otimista
      const undo = patchCachedTx(qc, row.id, patch)
      try {
        const r = await apiFetch<TxRow>(`/transactions/${encodeURIComponent(row.id)}`, { method: 'PATCH', body: patch, rev: row.rev })
        await refresh()
        return r
      } catch (e) { undo(); fail(e); return null }
    },
    [qc, refresh, fail],
  )

  /** Alterna pago ↔ pendente (o `qst` do app antigo): pago e cancelado viram pendente; pendente, atrasado e parcial viram pago hoje. */
  const toggleStatus = useCallback(
    (row: TxRow) => {
      const paid = !row.ps || row.ps === 'paid'
      return update(row, row.ps === 'cancel' || paid ? { ps: 'pend', pv: null, pd: null } : { ps: null, pv: null, pd: today })
    },
    [update, today],
  )

  /** Recria o que foi excluído. Ligado à agenda: pelo "pagar" da ocorrência (restaura o status); senão, o mesmo lançamento (mesmo id). */
  const restore = useCallback(
    async (rows: TxRow[]) => {
      try {
        for (const r of rows) {
          if (r.ag) {
            const partial = r.ps === 'part'
            await apiFetch(`/agenda/occurrences/${encodeURIComponent(r.ag)}/pay`, { method: 'POST', body: { date: r.pd ?? r.d, value: partial ? (r.pv ?? 0) : r.v, ...(partial ? { partial: true } : {}) } })
          } else await apiFetch('/transactions', { method: 'POST', body: strip(r) })
        }
        await refresh()
      } catch (e) { fail(e) }
    },
    [refresh, fail],
  )

  const remove = useCallback(
    async (rows: TxRow[]) => {
      if (!rows.length) return
      try {
        if (rows.length === 1) await apiFetch(`/transactions/${encodeURIComponent(rows[0].id)}`, { method: 'DELETE', rev: rows[0].rev })
        else await apiFetch('/transactions/batch', { method: 'POST', body: { ids: rows.map((r) => r.id), action: 'delete' } })
        await refresh()
        toast(`${rows.length} lançamento(s) excluído(s)`, () => void restore(rows))
      } catch (e) { fail(e) }
    },
    [refresh, toast, restore, fail],
  )

  /** Desfazer de um lançamento recém-criado: exclui o criado. */
  const undoCreate = useCallback(
    async (row: TxRow) => {
      try {
        await apiFetch(`/transactions/${encodeURIComponent(row.id)}`, { method: 'DELETE', rev: row.rev })
        await refresh()
      } catch (e) { fail(e) }
    },
    [refresh, fail],
  )

  const batch = useCallback(
    async (body: Record<string, unknown>, message: string) => {
      try {
        await apiFetch('/transactions/batch', { method: 'POST', body })
        await refresh()
        toast(message)
      } catch (e) { fail(e) }
    },
    [refresh, toast, fail],
  )

  const ensureCategory = useCallback(
    async (n: string, t: 'R' | 'D') => {
      await apiFetch('/categories', { method: 'POST', body: { n, t } })
      await qc.invalidateQueries({ queryKey: queryKeys.all.categories })
    },
    [qc],
  )

  return { create, createOnCard, update, toggleStatus, remove, restore, undoCreate, batch, ensureCategory, refresh, created: (r: TxRow) => `Lançado: ${formatBRL(r.v)} em ${r.c}` }
}
