'use client'
import { useState } from 'react'
import { parseMoney, formatBRL } from '@/domain/money'
import { weekday } from '@/domain/dates'
import { MONTHS, fwd } from '@/ui/format'
import { OccurrenceTable, type RowActions } from './OccurrenceRow'
import type { Occ } from './hooks'

type Props = {
  year: number
  month: number // 0–11
  occs: Occ[]
  wk0: number
  closeDay: string
  holiday: (iso: string) => string | null
  onStep: (d: -1 | 1) => void
  onAddItem: (input: { n: string; t: 'P' | 'R'; v: number; day: number; ym: string }) => void
  notify: (m: string) => void
  actions: RowActions
}

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Calendário do mês (`agCal`): marcadores por data efetiva, feriados, fechamento da fatura e o detalhe do dia. */
export function Calendar({ year, month, occs, wk0, closeDay, holiday, onStep, onAddItem, notify, actions }: Props) {
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`
  const [sel, setSel] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState<'P' | 'R'>('P')
  const [val, setVal] = useState('')
  const n = new Date(year, month + 1, 0).getDate()
  const lead = (weekday(`${ym}-01`) - wk0 + 7) % 7
  const inMonth = occs.filter((o) => o.ef.startsWith(ym))
  const day = sel.startsWith(ym) ? sel : ''
  const head = [...WD.slice(wk0), ...WD.slice(0, wk0)]

  const add = () => {
    const v = parseMoney(val)
    if (!name.trim()) return notify('Informe o nome do vencimento.')
    onAddItem({ n: name.trim(), t: type, v: v !== null && v >= 0 ? v : 0, day: +day.slice(8), ym })
    setName(''); setVal('')
  }

  return (
    <>
      <div className="card">
        <div className="row">
          <button className="ib" onClick={() => onStep(-1)} aria-label="Mês anterior">‹</button>
          <b style={{ fontSize: 18 }}>{MONTHS[month]} {year}</b>
          <button className="ib" onClick={() => onStep(1)} aria-label="Próximo mês">›</button>
          <span className="mut sm" style={{ margin: '0 0 0 12px' }}><span className="pos">●</span> receber · <span className="neg">●</span> pagar · borda vermelha: feriado · cinza: fim de semana</span>
        </div>
      </div>
      <div className="card">
        <div className="cal" data-testid="ag-cal">
          {head.map((h) => <div className="h" key={h}>{h}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} style={{ visibility: 'hidden', border: 0, background: 'none', cursor: 'default' }} />)}
          {Array.from({ length: n }, (_, i) => {
            const d = i + 1
            const s = `${ym}-${String(d).padStart(2, '0')}`
            const w = weekday(s)
            const ho = holiday(s)
            const os = inMonth.filter((o) => o.ef === s)
            return (
              <div key={s} data-testid={`cal-${d}`} className={`${w % 6 === 0 ? 'wk' : ''} ${ho ? 'ho' : ''} ${day === s ? 'sel' : ''}`} onClick={() => setSel(s)}>
                <div className="n">{d}</div>
                {ho && <div className="hn">{ho}</div>}
                {s === closeDay && <div className="mut">fecha fatura</div>}
                {os.slice(0, 3).map((o) => <div key={o.key} data-testid="cal-mark" className={`mk ${o.t === 'R' ? 'pos' : 'neg'}`}>{o.t === 'R' ? '+' : '−'}{formatBRL(o.v).replace('R$', '').trim()}</div>)}
                {os.length > 3 && <div className="mut">+{os.length - 3}</div>}
              </div>
            )
          })}
        </div>
      </div>
      <div className="card">
        <h3>{day ? `${fwd(day)}${holiday(day) ? ` · ${holiday(day)}` : ''}` : 'Toque em um dia'}</h3>
        {day ? (
          <>
            <OccurrenceTable items={inMonth.filter((o) => o.ef === day)} {...actions} />
            <div className="row" style={{ marginTop: 12 }}>
              <label style={{ flex: '2 1 180px' }}>Novo vencimento neste dia<input placeholder="Ex.: IPVA" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label style={{ flex: '0 1 130px' }}>Tipo<select value={type} onChange={(e) => setType(e.target.value as 'P' | 'R')}><option value="P">Pagar</option><option value="R">Receber</option></select></label>
              <label style={{ flex: '0 1 130px' }}>Valor<input inputMode="decimal" placeholder="0,00" value={val} onChange={(e) => setVal(e.target.value)} /></label>
              <button className="b s" onClick={add}>Adicionar</button>
            </div>
          </>
        ) : <p className="mut">O detalhe do dia aparece aqui.</p>}
      </div>
    </>
  )
}
