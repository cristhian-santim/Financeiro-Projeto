'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { parseMoney, formatBRL } from '@/domain/money'
import { Icon } from '@/ui/shell/Icon'
import type { CategoryRow, TxRow } from './hooks'

type Props = {
  categories: CategoryRow[]
  /** Lançamentos recentes (mais novos primeiro): sugerem descrições e lembram a categoria de cada uma. */
  history: { s: string; t: 'R' | 'D'; c: string }[]
  defaultDate: string
  person: string
  create: (t: { d: string; s: string; t: 'R' | 'D'; c: string; v: number; pe: string; fp: string }) => Promise<TxRow | null>
  onCreated: (row: TxRow) => void
  notify: (message: string, undo?: () => void) => void
  undoCreate: (row: TxRow) => void
  onMore: (pre: { t: 'R' | 'D'; d: string; s: string; c: string; v: string }) => void
}

/** Linha de lançamento rápido (o `qa` do app antigo). */
export function QuickAdd({ categories, history, defaultDate, person, create, onCreated, notify, undoCreate, onMore }: Props) {
  const [type, setType] = useState<'R' | 'D'>('D')
  const [date, setDate] = useState(defaultDate)
  const [desc, setDesc] = useState('')
  const [value, setValue] = useState('')
  const [lastCat, setLastCat] = useState<Record<'R' | 'D', string>>({ D: '', R: '' })
  const descRef = useRef<HTMLInputElement>(null)
  useEffect(() => setDate(defaultDate), [defaultDate])

  const suggestions = useMemo(() => [...new Set(history.map((h) => h.s))].slice(0, 60), [history])
  const list = categories.filter((c) => c.t === type)
  const fallback = type === 'D' ? list.find((c) => c.n === 'Alimentação')?.n ?? list[0]?.n ?? '' : list[0]?.n ?? ''
  const cat = list.some((c) => c.n === lastCat[type]) ? lastCat[type] : fallback

  async function submit() {
    if (!date || !cat) return notify('Informe a data e a categoria.')
    const v = parseMoney(value)
    if (v === null || !(v > 0)) return notify('Informe um valor maior que zero.')
    const row = await create({ d: date, s: desc.trim(), t: type, c: cat, v, pe: person || 'Casa', fp: '' })
    if (!row) return
    setDesc('')
    setValue('')
    notify(`Lançado: ${formatBRL(v)} em ${cat}`, () => undoCreate(row))
    onCreated(row)
    descRef.current?.focus()
  }

  // descrição já usada: sugere a categoria da última vez (o `qsPick` do app antigo)
  function pickByDescription(text: string) {
    const k = text.trim().toLowerCase()
    const m = k && history.find((h) => h.t === type && h.s.toLowerCase() === k)
    if (m && categories.some((c) => c.t === type && c.n === m.c)) setLastCat((l) => ({ ...l, [type]: m.c }))
  }

  return (
    <div className="card qa">
      <div className="qrow">
        <div className="seg">
          <button className={type === 'D' ? 'on' : ''} aria-pressed={type === 'D'} onClick={() => setType('D')}>Despesa</button>
          <button className={type === 'R' ? 'on' : ''} aria-pressed={type === 'R'} onClick={() => setType('R')}>Receita</button>
        </div>
        <input type="date" aria-label="Data" value={date} onChange={(e) => setDate(e.target.value)} />
        <input ref={descRef} list="dsug" placeholder="Descrição (ex.: pão)" aria-label="Descrição" value={desc} onChange={(e) => { setDesc(e.target.value); pickByDescription(e.target.value) }} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
        <select aria-label="Categoria" value={cat} onChange={(e) => setLastCat({ ...lastCat, [type]: e.target.value })}>
          {list.map((c) => <option key={c.id} value={c.n}>{c.n}</option>)}
        </select>
        <input inputMode="decimal" placeholder="0,00" aria-label="Valor" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
        <button className="b" onClick={() => void submit()}><Icon name="plus" /> Adicionar</button>
        <button className="lk" onClick={() => onMore({ t: type, d: date, s: desc, c: cat, v: value })}>Mais opções</button>
      </div>
      <datalist id="dsug">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  )
}
