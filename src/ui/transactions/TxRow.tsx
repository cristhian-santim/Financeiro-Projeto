'use client'
import { memo } from 'react'
import { formatBRL } from '@/domain/money'
import { txStatus } from '@/domain/status'
import { daysBetween } from '@/ui/format'
import { avatarColor } from '@/ui/people'
import { Icon } from '@/ui/shell/Icon'
import type { TxRow as Row } from './hooks'

type Props = {
  row: Row
  color: string
  today: string
  selected: boolean
  onSelect: (id: string) => void
  onOpen: (row: Row) => void
  onStatus: (row: Row) => void
  onDuplicate: (row: Row) => void
  onDelete: (row: Row) => void
}

export const ROW_HEIGHT = 52

function chip(row: Row, today: string) {
  if (row.h) return { cls: '', label: 'não conta' }
  const s = txStatus(row, today)
  const R = row.t === 'R'
  const label = { paid: R ? 'Recebido' : 'Pago', pend: 'Pendente', late: `Atrasado ${daysBetween(row.d, today)}d`, part: 'Parcial', cancel: 'Cancelado' }[s]
  return { cls: s, label }
}

/** Uma linha de lançamento. `memo`: só redesenha quando a própria linha (ou a seleção dela) muda. */
export const TxRow = memo(function TxRow({ row, color, today, selected, onSelect, onOpen, onStatus, onDuplicate, onDelete }: Props) {
  const R = row.t === 'R'
  const pe = row.pe || 'Casa'
  const signed = (R ? 1 : -1) * row.v
  const st = chip(row, today)
  return (
    <div role="row" data-id={row.id} className={`vt-row ${row.h ? 'hh' : ''} ${row.ps === 'cancel' ? 'cx' : ''}`} style={{ height: ROW_HEIGHT }} onClick={() => onOpen(row)}>
      <div role="cell" className="ck" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={selected} onChange={() => onSelect(row.id)} aria-label="Selecionar" />
      </div>
      <div role="cell" className="dtc">
        {row.d.slice(8)}/{row.d.slice(5, 7)}
        {row.sd ? <span title="Data simbólica: a planilha não tem a data real deste valor. Edite quando souber."> ◔</span> : null}
      </div>
      <div role="cell" className="vt-desc">
        <div className="nm">
          {row.s || <span className="mut">sem descrição</span>}
          {row.dv ? <span className="tag late">revisar</span> : null}
          {row.rw ? <span className="tag">reembolso</span> : null}
          {row.nt ? <span title={row.nt}> 📝</span> : null}
        </div>
        {row.it && row.it !== row.s ? <div className="sub">{row.it}</div> : null}
      </div>
      <div role="cell" className="vt-cat"><span className="chip"><i style={{ background: color }} />{row.c}</span></div>
      <div role="cell" className="vt-pe"><span className="av" style={{ background: avatarColor(pe) }} title={pe}>{pe === 'Casa' ? '⌂' : pe[0]}</span></div>
      <div role="cell" className={`r vl ${signed < 0 ? 'neg' : 'pos'}`}>{signed < 0 ? '−' : '+'} {formatBRL(Math.abs(row.v))}</div>
      <div role="cell" onClick={(e) => e.stopPropagation()}>
        {row.h ? <span className="tag">{st.label}</span> : (
          <button className={`tag ${st.cls}`} title="Clique para alternar entre pago e pendente" onClick={() => onStatus(row)}>{st.label}</button>
        )}
      </div>
      <div role="cell" className="act" onClick={(e) => e.stopPropagation()}>
        <button className="ib sm" title="Duplicar" aria-label="Duplicar" onClick={() => onDuplicate(row)}><Icon name="copy" /></button>
        <button className="ib sm" title="Excluir" aria-label="Excluir" onClick={() => onDelete(row)}><Icon name="trash" /></button>
      </div>
    </div>
  )
})
