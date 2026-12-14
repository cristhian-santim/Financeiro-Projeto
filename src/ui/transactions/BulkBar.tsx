'use client'
import { useState } from 'react'
import { PEOPLE } from '@/ui/people'
import type { CategoryRow } from './hooks'

type Props = {
  count: number
  categories: CategoryRow[]
  onCategory: (category: string, type: 'R' | 'D') => void
  onPerson: (person: string) => void
  onStatus: (value: 'paid' | 'pend') => void
  onDelete: () => void
  onClear: () => void
  notify: (message: string) => void
}

/** Barra de ações em lote (aparece com lançamentos selecionados). */
export function BulkBar({ count, categories, onCategory, onPerson, onStatus, onDelete, onClear, notify }: Props) {
  const [cat, setCat] = useState('')
  const [person, setPerson] = useState('')
  if (!count) return null
  const byType = (t: 'R' | 'D') => categories.filter((c) => c.t === t)
  return (
    <div className="bulk">
      <b>{count} selecionado(s)</b>
      <select aria-label="Mudar categoria" value={cat} onChange={(e) => setCat(e.target.value)}>
        <option value="">Mudar categoria…</option>
        <optgroup label="Despesas">{byType('D').map((c) => <option key={c.id} value={`D|${c.n}`}>{c.n}</option>)}</optgroup>
        <optgroup label="Receitas">{byType('R').map((c) => <option key={c.id} value={`R|${c.n}`}>{c.n}</option>)}</optgroup>
      </select>
      <button className="b s" onClick={() => { if (!cat) return notify('Escolha a categoria.'); onCategory(cat.slice(2), cat[0] as 'R' | 'D'); setCat('') }}>Aplicar</button>
      <select aria-label="Mudar pessoa" value={person} onChange={(e) => setPerson(e.target.value)}>
        <option value="">Mudar pessoa…</option>
        {PEOPLE.map((p) => <option key={p}>{p}</option>)}
      </select>
      <button className="b s" onClick={() => { if (!person) return notify('Escolha a pessoa.'); onPerson(person); setPerson('') }}>Aplicar</button>
      <button className="b s" onClick={() => onStatus('paid')}>Pago/recebido</button>
      <button className="b s" onClick={() => onStatus('pend')}>Pendente</button>
      <button className="b s dng" aria-label="Excluir selecionados" onClick={onDelete}>Excluir</button>
      <button className="lk" onClick={onClear}>Limpar seleção</button>
    </div>
  )
}
