'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatBRL } from '@/domain/money'
import { localToday } from '@/ui/format'
import { useToast } from '@/ui/shell/Toast'
import { BulkBar } from '@/ui/transactions/BulkBar'
import { EditDialog } from '@/ui/transactions/EditDialog'
import { TxTable } from '@/ui/transactions/TxTable'
import { useCategories, useTransactionsQuery, useTxActions, type TxRow } from '@/ui/transactions/hooks'

type Status = '' | 'pend' | 'paid' | 'late'

/** Revisão de status (`pRev`): lançamentos do mês atual em diante, filtro por situação e correção em lote. */
export function ReviewScreen({ today = localToday() }: { today?: string }) {
  const { toast } = useToast()
  const [status, setStatus] = useState<Status>('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const params = useMemo(() => ({ from: `${today.slice(0, 7)}-01`, to: '9999-12-31', limit: '500', ...(status ? { status: status === 'pend' ? 'open' : status } : {}) }), [today, status])
  const { items, loading, loadingMore, error, refetch } = useTransactionsQuery(params)
  const cats = useCategories().data ?? []
  const actions = useTxActions(today)
  const colors = useMemo(() => new Map(cats.map((c) => [c.n, c.c])), [cats])
  const sel = useMemo(() => items.filter((t) => selected.has(t.id)), [items, selected])
  const editing = openId ? items.find((t) => t.id === openId) ?? null : null

  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(items.map((t) => t.id))
      const next = new Set([...s].filter((id) => ids.has(id)))
      return next.size === s.size ? s : next
    })
  }, [items])
  const toggle = useCallback((id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])
  const clear = () => setSelected(new Set())
  const done = <T,>(p: Promise<T>) => void p.then(clear)

  return (
    <>
      <div className="card">
        <h3>Revisão de status</h3>
        <p className="mut sm">Confira os lançamentos do mês atual em diante, marque vários e corrija a situação em lote (pago, pendente). Parcial e cancelado se ajustam em cada lançamento, pelo botão “…”.</p>
        <div className="row" style={{ alignItems: 'center' }}>
          <select aria-label="Filtro de status" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            <option value="">Qualquer status</option><option value="pend">Pendentes</option><option value="paid">Pagos e recebidos</option><option value="late">Atrasados</option>
          </select>
          <button className="b s" onClick={() => setSelected(new Set(items.map((t) => t.id)))}>Selecionar todos os listados</button>
          <span className="mut sm" data-testid="rev-count">{items.length} lançamento(s){loadingMore ? ' (carregando…)' : ''} · {formatBRL(items.filter((t) => !t.h && t.ps !== 'cancel').reduce((s, t) => s + (t.t === 'R' ? t.v : -t.v), 0))} no saldo</span>
        </div>
        <BulkBar
          count={sel.length}
          categories={cats}
          notify={toast}
          onClear={clear}
          onCategory={(c, t) => done(actions.batch({ ids: sel.filter((x) => x.t === t).map((x) => x.id), action: 'category', category: c, type: t }, `Categoria alterada para ${c}.`))}
          onPerson={(p) => done(actions.batch({ ids: sel.map((x) => x.id), action: 'person', person: p }, `${sel.length} lançamento(s) atribuído(s) a ${p}`))}
          onStatus={(v) => done(actions.batch({ ids: sel.map((x) => x.id), action: 'status', value: v }, `${sel.length} lançamento(s) atualizado(s).`))}
          onDelete={() => { void actions.remove(sel); clear() }}
        />
      </div>
      {error ? (
        <div className="card empty"><h3>Não consegui carregar</h3><p>{error.message}</p><button className="b" onClick={() => void refetch()}>Tentar de novo</button></div>
      ) : loading ? (
        <div className="card"><p className="mut">Carregando…</p></div>
      ) : items.length === 0 ? (
        <div className="card empty"><h3>Nada para revisar</h3><p>Nenhum lançamento do mês atual em diante com esse filtro.</p></div>
      ) : (
        <TxTable
          items={items}
          byDay
          colors={colors}
          today={today}
          selected={selected}
          onSelect={toggle}
          onSelectAll={(on) => setSelected(on ? new Set(items.map((t) => t.id)) : new Set())}
          onOpen={(r) => setOpenId(r.id)}
          onStatus={(r) => void actions.toggleStatus(r)}
          onDuplicate={() => toast('Para duplicar, use a tela de Lançamentos.')}
          onDelete={(r) => void actions.remove([r])}
        />
      )}
      {editing && (
        <EditDialog
          key={editing.id}
          row={editing}
          defaultDate={today}
          categories={cats}
          today={today}
          notify={toast}
          onClose={() => setOpenId(null)}
          onCreate={async () => null}
          onUpdate={actions.update}
          onDuplicate={() => undefined}
          onDelete={(r: TxRow) => void actions.remove([r])}
          ensureCategory={actions.ensureCategory}
        />
      )}
    </>
  )
}
