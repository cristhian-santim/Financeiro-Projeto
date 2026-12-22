'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sumBy } from '@/domain/aggregates'
import type { CardAccount } from '@/domain/cards'
import { apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'
import { formatBRL } from '@/domain/money'
import { inPeriod } from '@/ui/period/range'
import { useMonth, usePeriodActions, usePerson, useYear } from '@/ui/period/PeriodProvider'
import { localToday } from '@/ui/format'
import { listWorkbook } from '@/ui/data/exportList'
import { saveBlob } from '@/ui/data/DataScreen'
import { Icon } from '@/ui/shell/Icon'
import { useToast } from '@/ui/shell/Toast'
import { BulkBar } from './BulkBar'
import { EditDialog, type Prefill } from './EditDialog'
import { Filters } from './Filters'
import { QuickAdd } from './QuickAdd'
import { TxTable } from './TxTable'
import { NO_FILTERS, useCategories, useTransactions, useTxActions, type TxFilters, type TxRow } from './hooks'

type DialogState = { id: string | null; snapshot: TxRow | null; prefill?: Prefill }

type Props = { today?: string; initialQuery?: string; initialCategory?: string; initialType?: 'D' | 'R' | ''; openNew?: 'D' | 'R' }

/** Tela de Lançamentos (`pDiario`): lançamento rápido, filtros, resumo, lista virtualizada, lote e painel de edição. */
export function TransactionsScreen({ today = localToday(), initialQuery = '', initialCategory = '', initialType = '', openNew }: Props) {
  const year = useYear()
  const month = useMonth()
  const person = usePerson()
  const setPeriod = usePeriodActions()
  const { toast } = useToast()
  const [filters, setFilters] = useState<TxFilters>({ ...NO_FILTERS, q: initialQuery, category: initialCategory, type: initialType })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<DialogState | null>(openNew ? { id: null, snapshot: null, prefill: { t: openNew } } : null)

  const { items, loading, loadingMore, stale, error, refetch } = useTransactions(year, month, person, filters)
  const cats = useCategories().data ?? []
  const actions = useTxActions(today)
  const accountsQ = useQuery({ queryKey: [...queryKeys.all.cards, 'accounts'], queryFn: () => apiFetch<{ items: CardAccount[] }>('/cards/accounts') })
  const accounts = accountsQ.data?.items ?? []

  const colors = useMemo(() => new Map(cats.map((c) => [c.n, c.c])), [cats])
  const counted = useMemo(() => items.filter((t) => t.ps !== 'cancel' && !t.h), [items])
  const D = sumBy(counted, 'D'), R = sumBy(counted, 'R')
  const history = useMemo(() => items.filter((t) => !t.h && t.s).map((t) => ({ s: t.s, t: t.t, c: t.c })), [items])
  const sel = useMemo(() => items.filter((t) => selected.has(t.id)), [items, selected])
  const defaultDate = inPeriod(today, year, month) ? today : `${year}-${String(month < 0 ? 1 : month + 1).padStart(2, '0')}-01`

  // seleção só vale para o que está na lista (um filtro novo não deixa itens invisíveis marcados)
  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(items.map((t) => t.id))
      const next = new Set([...s].filter((id) => ids.has(id)))
      return next.size === s.size ? s : next
    })
  }, [items])

  const toggle = useCallback((id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])
  const selectAll = useCallback((on: boolean) => setSelected(on ? new Set(items.map((t) => t.id)) : new Set()), [items])
  const open = useCallback((row: TxRow) => setDialog({ id: row.id, snapshot: row }), [])
  const closeDialog = useCallback(() => setDialog(null), [])
  const del = useCallback((row: TxRow) => void actions.remove([row]), [actions])

  const duplicate = useCallback(async (row: TxRow) => {
    const copy = await actions.create({ d: inPeriod(today, year, month) ? today : row.d, s: row.s, t: row.t, c: row.c, v: row.v, pe: row.pe || 'Casa', fp: row.fp || '', ...(row.nt ? { nt: row.nt } : {}) })
    if (copy) { toast('Duplicado. Ajuste o que precisar.'); setDialog({ id: copy.id, snapshot: copy }) }
  }, [actions, today, year, month, toast])

  const afterCreate = useCallback((row: TxRow) => {
    if (!inPeriod(row.d, year, month)) setPeriod({ year: +row.d.slice(0, 4), month: month >= 0 ? +row.d.slice(5, 7) - 1 : -1 })
  }, [year, month, setPeriod])

  const bulk = {
    category: (c: string, t: 'R' | 'D') => {
      const n = sel.filter((x) => x.t === t).length
      if (!n) return toast(`Nenhum lançamento selecionado é do tipo ${t === 'R' ? 'receita' : 'despesa'}.`)
      void actions.batch({ ids: sel.map((x) => x.id), action: 'category', category: c, type: t }, `${n} lançamento(s) movido(s) para ${c}`).then(() => setSelected(new Set()))
    },
    person: (p: string) => void actions.batch({ ids: sel.map((x) => x.id), action: 'person', person: p }, `${sel.length} lançamento(s) atribuído(s) a ${p}`).then(() => setSelected(new Set())),
    status: (v: 'paid' | 'pend') => void actions.batch({ ids: sel.map((x) => x.id), action: 'status', value: v }, `${sel.length} lançamento(s) marcado(s) como ${v === 'paid' ? 'pago/recebido' : 'pendente'}`).then(() => setSelected(new Set())),
    remove: () => { void actions.remove(sel); setSelected(new Set()) },
  }

  const exportList = useCallback(async () => {
    if (!items.length) return toast('Nenhum lançamento na lista para exportar.')
    try {
      saveBlob(new Blob([(await listWorkbook(items, today)) as BlobPart]), 'Lancamentos-filtrados.xlsx')
    } catch {
      toast('Não consegui gerar a planilha.')
    }
  }, [items, today, toast])

  const editing = dialog?.id ? items.find((t) => t.id === dialog.id) ?? dialog.snapshot : null

  return (
    <>
      <QuickAdd
        categories={cats}
        history={history}
        defaultDate={defaultDate}
        person={person}
        create={actions.create}
        onCreated={afterCreate}
        notify={toast}
        undoCreate={(r) => void actions.undoCreate(r)}
        onMore={(pre) => setDialog({ id: null, snapshot: null, prefill: pre })}
      />
      <Filters value={filters} onChange={setFilters} categories={cats} onExport={exportList} />

      <div id="lst">
        <div className="sumline" data-testid="sumline" aria-busy={loadingMore || stale}>
          <span><b>{items.length}</b> lançamento(s)</span>
          <span>Despesas <b className="neg">{formatBRL(D)}</b></span>
          <span>Receitas <b className="pos">{formatBRL(R)}</b></span>
          <span>Saldo <b className={R - D < 0 ? 'neg' : 'pos'}>{formatBRL(R - D)}</b></span>
          {(loadingMore || stale) && <span className="mut">atualizando…</span>}
        </div>

        <BulkBar
          count={sel.length}
          categories={cats}
          onCategory={bulk.category}
          onPerson={bulk.person}
          onStatus={bulk.status}
          onDelete={bulk.remove}
          onClear={() => setSelected(new Set())}
          notify={toast}
        />

        {error ? (
          <div className="card empty"><h3>Não consegui carregar os lançamentos</h3><p>{error.message}</p><button className="b" onClick={() => void refetch()}>Tentar de novo</button></div>
        ) : loading ? (
          <div className="card"><p className="mut">Carregando…</p></div>
        ) : items.length === 0 && !loadingMore ? (
          <div className="card empty">
            <h3>Nada por aqui</h3>
            <p>Nenhum lançamento neste período com esses filtros.</p>
            <p className="mut sm">Esperava ver seus dados? Traga o backup do app antigo em <a href="/dados">Dados → Importar backup</a>.</p>
            <button className="b" onClick={() => setDialog({ id: null, snapshot: null, prefill: { t: 'D' } })}><Icon name="plus" /> Novo lançamento</button>
          </div>
        ) : (
          <TxTable
            items={items}
            byDay={month >= 0}
            colors={colors}
            today={today}
            selected={selected}
            onSelect={toggle}
            onSelectAll={selectAll}
            onOpen={open}
            onStatus={(r) => void actions.toggleStatus(r)}
            onDuplicate={(r) => void duplicate(r)}
            onDelete={del}
          />
        )}
      </div>

      {dialog && (
        <EditDialog
          key={dialog.id ?? `novo-${JSON.stringify(dialog.prefill ?? {})}`}
          row={editing}
          prefill={dialog.prefill}
          defaultDate={defaultDate}
          categories={cats}
          today={today}
          notify={toast}
          onClose={closeDialog}
          onCreate={async (input) => { const r = await actions.create(input as never); if (r) afterCreate(r); return r }}
          onUpdate={actions.update}
          onDuplicate={(r) => void duplicate(r)}
          onDelete={del}
          ensureCategory={actions.ensureCategory}
          accounts={accounts}
          onCard={actions.createOnCard}
        />
      )}
    </>
  )
}
