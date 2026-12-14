'use client'
import { useMemo } from 'react'
import { MONTHS } from '@/ui/format'
import { useMonth, usePeriodActions, useYear } from './PeriodProvider'

/** Controles de período da barra superior (`topbar` do app antigo): ‹ mês/ano ›, Mês | Ano, Hoje. */
export function PeriodControls() {
  const year = useYear()
  const month = useMonth()
  const setPeriod = usePeriodActions()
  const years = useMemo(() => {
    const now = new Date().getFullYear()
    const a = new Set([now - 2, now - 1, now, now + 1, year])
    return [...a].sort()
  }, [year])

  const step = (d: -1 | 1) => {
    if (month < 0) return setPeriod({ year: year + d })
    const m = month + d
    if (m < 0) setPeriod({ year: year - 1, month: 11 })
    else if (m > 11) setPeriod({ year: year + 1, month: 0 })
    else setPeriod({ month: m })
  }
  const today = () => { const n = new Date(); setPeriod({ year: n.getFullYear(), month: month < 0 ? -1 : n.getMonth() }) }

  return (
    <>
      <div className="per">
        <button className="ib" onClick={() => step(-1)} aria-label="Período anterior">‹</button>
        {month >= 0 ? (
          <select aria-label="Mês" value={month} onChange={(e) => setPeriod({ month: Number(e.target.value) })}>
            {MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        ) : <span className="pl">Ano todo</span>}
        <select aria-label="Ano" value={year} onChange={(e) => setPeriod({ year: Number(e.target.value) })}>
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
        <button className="ib" onClick={() => step(1)} aria-label="Próximo período">›</button>
      </div>
      <div className="seg">
        <button className={month >= 0 ? 'on' : ''} aria-pressed={month >= 0} onClick={() => setPeriod({ month: month >= 0 ? month : new Date().getMonth() })}>Mês</button>
        <button className={month < 0 ? 'on' : ''} aria-pressed={month < 0} onClick={() => setPeriod({ month: -1 })}>Ano</button>
      </div>
      <button className="lk" onClick={today}>Hoje</button>
    </>
  )
}
