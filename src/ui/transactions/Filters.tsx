'use client'
import { useEffect, useState } from 'react'
import { hasFilters, NO_FILTERS, type CategoryRow, type TxFilters } from './hooks'

type Props = { value: TxFilters; onChange: (f: TxFilters) => void; categories: CategoryRow[]; onExport?: () => void }

/** Barra de filtros da lista (tipo, status, categoria, texto, "não contados"). O texto só vai para a API depois de 250 ms parado. */
export function Filters({ value, onChange, categories, onExport }: Props) {
  const [text, setText] = useState(value.q)
  useEffect(() => setText(value.q), [value.q])
  useEffect(() => {
    if (text === value.q) return
    const t = setTimeout(() => onChange({ ...value, q: text }), 250)
    return () => clearTimeout(t)
  }, [text, value, onChange])

  return (
    <div className="fbar">
      <div className="seg">
        {([['', 'Todos'], ['D', 'Despesas'], ['R', 'Receitas']] as const).map(([v, n]) => (
          <button key={v} className={value.type === v ? 'on' : ''} aria-pressed={value.type === v} onClick={() => onChange({ ...value, type: v })}>{n}</button>
        ))}
      </div>
      <select aria-label="Filtro de status" style={{ width: 'auto' }} value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value as TxFilters['status'] })}>
        <option value="">Qualquer status</option>
        <option value="pend">Pendentes</option>
        <option value="paid">Pagos e recebidos</option>
        <option value="late">Atrasados</option>
      </select>
      <select aria-label="Filtrar por categoria" style={{ width: 'auto' }} value={value.category} onChange={(e) => onChange({ ...value, category: e.target.value })}>
        <option value="">Todas as categorias</option>
        {categories.map((c) => <option key={`${c.t}-${c.n}`} value={c.n}>{c.n}</option>)}
      </select>
      <input className="fs" placeholder="Filtrar esta lista…" aria-label="Filtrar lista" value={text} onChange={(e) => setText(e.target.value)} />
      <label className="chk">
        <input type="checkbox" checked={value.hidden} onChange={(e) => onChange({ ...value, hidden: e.target.checked })} /> Mostrar não contados
      </label>
      {hasFilters(value) && <button className="lk" onClick={() => { setText(''); onChange(NO_FILTERS) }}>Limpar filtros</button>}
      {onExport && <button className="b s" style={{ marginLeft: 'auto' }} onClick={onExport}>Exportar lista</button>}
    </div>
  )
}
