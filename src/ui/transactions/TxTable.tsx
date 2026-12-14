'use client'
import { useCallback, useMemo } from 'react'
import { formatBRL } from '@/domain/money'
import { fwd, monthYear } from '@/ui/format'
import { TxRow, ROW_HEIGHT } from './TxRow'
import { VirtualList } from './VirtualList'
import type { TxRow as Row } from './hooks'
import './transactions.css'

type Flat = { kind: 'head'; key: string; label: string; d: number; r: number } | { kind: 'tx'; row: Row }
const HEAD_HEIGHT = 36

/** Agrupa (já em ordem decrescente de data) por dia, no mês, ou por mês, no ano; cada grupo traz o total de despesas e receitas que contam. */
export function groupRows(items: Row[], byDay: boolean): Flat[] {
  const out: Flat[] = []
  let cur: Extract<Flat, { kind: 'head' }> | null = null
  for (const t of items) {
    const key = byDay ? t.d : t.d.slice(0, 7)
    if (!cur || cur.key !== key) {
      cur = { kind: 'head', key, label: byDay ? fwd(t.d) : monthYear(key), d: 0, r: 0 }
      out.push(cur)
    }
    if (t.ps !== 'cancel' && !t.h) {
      if (t.t === 'D') cur.d += t.v
      else cur.r += t.v
    }
    out.push({ kind: 'tx', row: t })
  }
  return out
}

type Props = {
  items: Row[]
  byDay: boolean
  colors: Map<string, string>
  today: string
  selected: Set<string>
  onSelect: (id: string) => void
  onSelectAll: (checked: boolean) => void
  onOpen: (row: Row) => void
  onStatus: (row: Row) => void
  onDuplicate: (row: Row) => void
  onDelete: (row: Row) => void
}

export function TxTable({ items, byDay, colors, today, selected, onSelect, onSelectAll, onOpen, onStatus, onDuplicate, onDelete }: Props) {
  const flat = useMemo(() => groupRows(items, byDay), [items, byDay])
  const heightOf = useCallback((f: Flat) => (f.kind === 'head' ? HEAD_HEIGHT : ROW_HEIGHT), [])
  const allOn = items.length > 0 && items.every((t) => selected.has(t.id))
  return (
    <div className="card vt" style={{ padding: '6px 10px' }}>
      <div className="vt-row vt-th" role="row">
        <div role="columnheader" className="ck"><input type="checkbox" checked={allOn} onChange={(e) => onSelectAll(e.target.checked)} aria-label="Selecionar todos" /></div>
        <div role="columnheader" className="dtc">Data</div>
        <div role="columnheader">Descrição</div>
        <div role="columnheader" className="vt-cat">Categoria</div>
        <div role="columnheader" className="vt-pe">Pessoa</div>
        <div role="columnheader" className="r">Valor</div>
        <div role="columnheader">Status</div>
        <div role="columnheader" />
      </div>
      <VirtualList
        items={flat}
        heightOf={heightOf}
        testId="tx-scroll"
        label="Lançamentos"
        renderItem={(f) =>
          f.kind === 'head' ? (
            <div className="vt-gh" role="row">
              <b>{f.label}</b>
              <span className="mut">{f.d ? `Despesas ${formatBRL(f.d)}` : ''}{f.d && f.r ? ' · ' : ''}{f.r ? `Receitas ${formatBRL(f.r)}` : ''}</span>
            </div>
          ) : (
            <TxRow row={f.row} color={colors.get(f.row.c) ?? '#8a948e'} today={today} selected={selected.has(f.row.id)} onSelect={onSelect} onOpen={onOpen} onStatus={onStatus} onDuplicate={onDuplicate} onDelete={onDelete} />
          )
        }
      />
    </div>
  )
}
