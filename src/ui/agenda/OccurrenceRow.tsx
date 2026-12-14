'use client'
import { formatBRL, parseMoney } from '@/domain/money'
import { centsToInput, daysBetween, fdt, fwd } from '@/ui/format'
import type { Occ } from './hooks'

export type RowActions = {
  today: string
  onQuick: (o: Occ) => void
  onConfirm: (o: Occ) => void
  onUndo: (o: Occ) => void
  onCancel: (o: Occ) => void
  onValue: (o: Occ, cents: number) => void
}

/** Uma linha de vencimento (`agRow`): rótulo de situação, valor previsto editável e as ações da baixa. */
export function OccurrenceRow({ o, today, onQuick, onConfirm, onUndo, onCancel, onValue }: RowActions & { o: Occ }) {
  const R = o.t === 'R'
  const s = o.status
  const days = daysBetween(o.ef, today)
  const soon = s === 'pend' && o.ef >= today && daysBetween(today, o.ef) <= 3
  const editable = (s === 'pend' || s === 'late') && !o.fat
  const tag =
    s === 'paid' ? <span className="tag paid">{R ? 'Recebido' : 'Pago'} em {fdt(o.pd)}</span>
    : s === 'cancel' ? <span className="tag">Cancelado</span>
    : s === 'part' ? <span className="tag" style={{ background: '#f6c58a', color: '#4a2b00' }}>Parcial: {formatBRL(o.pv ?? 0)} {R ? 'recebidos' : 'pagos'}, falta {formatBRL(o.v - (o.pv ?? 0))}</span>
    : s === 'late' ? <span className="tag late">Atrasado há {days} dia(s)</span>
    : <span className={`tag ${soon ? 'soon' : ''}`}>Pendente</span>
  return (
    <tr data-testid="occ-row" data-key={o.key}>
      <td style={{ whiteSpace: 'normal' }}>
        <span style={{ color: R ? 'var(--pos)' : 'var(--neg)' }}>●</span> <b>{o.n}</b>
        <div className="mut sm" style={{ margin: 0 }}>
          dia {+o.nom.slice(8)} → <b>{fwd(o.ef)}</b>{o.nom !== o.ef ? ` (data nominal ${fwd(o.nom)})` : ''}
          {o.match && s !== 'paid' ? ` · já existe lançamento de ${formatBRL(o.match.v)}, a baixa vai vincular a ele` : ''}
        </div>
      </td>
      <td className={`r ${R ? 'pos' : 'neg'}`}>
        {editable ? (
          <input
            key={`${o.key}-${o.v}`}
            style={{ width: 92, textAlign: 'right' }}
            defaultValue={centsToInput(o.v)}
            aria-label="Valor previsto deste mês"
            onBlur={(e) => {
              const v = parseMoney(e.target.value)
              if (v === null || v < 0) { e.target.value = centsToInput(o.v); return }
              if (v !== o.v) onValue(o, v)
            }}
          />
        ) : formatBRL(o.v)}
      </td>
      <td>{tag}</td>
      <td className="r" style={{ whiteSpace: 'normal' }}>
        {s === 'paid' || s === 'cancel' ? (
          <button className="lk" onClick={() => onUndo(o)}>{s === 'paid' ? 'Desfazer' : 'Reabrir'}</button>
        ) : s === 'part' ? (
          <>
            <button className="lk" onClick={() => onQuick(o)}>Quitar o restante</button>
            <button className="lk" onClick={() => onUndo(o)}>Desfazer</button>
          </>
        ) : (
          <>
            <button className="lk" onClick={() => onQuick(o)}>{R ? 'Receber hoje' : 'Pagar hoje'}</button>
            <button className="lk" onClick={() => onConfirm(o)}>Confirmar…</button>
            <button className="lk" onClick={() => onCancel(o)}>Cancelar</button>
          </>
        )}
      </td>
    </tr>
  )
}

/** Tabela de vencimentos, ou "Nada por aqui." */
export function OccurrenceTable({ items, ...actions }: { items: Occ[] } & RowActions) {
  if (!items.length) return <p className="mut">Nada por aqui.</p>
  return <div className="tw"><table><tbody>{items.map((o) => <OccurrenceRow key={o.key} o={o} {...actions} />)}</tbody></table></div>
}
