'use client'
import { useEffect, useState } from 'react'
import { formatBRL, parseMoney } from '@/domain/money'
import { apiFetch } from '@/ui/api'
import { centsToInput } from '@/ui/format'
import { PEOPLE } from '@/ui/people'
import { useCategories } from '@/ui/transactions/hooks'
import { Icon } from '@/ui/shell/Icon'
import { useAgendaItems, useAgendaParams, useAgendaWrite, type AgendaItem } from './hooks'

const RULES: [string, string][] = [['next', 'Próximo dia útil'], ['prev', 'Dia útil anterior'], ['keep', 'Manter a data']]
const FREQ: [string, string][] = [['m', 'Todo mês'], ['a', 'Todo ano'], ['p', 'Parcelado'], ['u', 'Uma vez']]

function ItemCard({ it, cats, onPatch, armed, onDelete }: { it: AgendaItem; cats: { n: string; t: string }[]; onPatch: (it: AgendaItem, body: Record<string, unknown>) => void; armed: boolean; onDelete: () => void }) {
  const Fld = ({ l, children }: { l: string; children: React.ReactNode }) => <label className="fl"><span>{l}</span>{children}</label>
  const sel = (k: 'rule' | 'fr' | 't', opts: [string, string][], label: string) => (
    <select aria-label={label} value={String(it[k])} onChange={(e) => onPatch(it, k === 't' ? { t: e.target.value, rule: e.target.value === 'R' ? 'prev' : 'next' } : k === 'fr' && e.target.value === 'p' && !it.np ? { fr: 'p', np: 2 } : { [k]: e.target.value })}>
      {opts.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
    </select>
  )
  const catNames = cats.filter((c) => c.t === (it.t === 'R' ? 'R' : 'D')).map((c) => c.n)
  if (!catNames.includes(it.c)) catNames.push(it.c)
  return (
    <div className={`itm ${it.day == null ? 'tbd' : ''}`}>
      <div className="ih">
        <input key={it.rev + it.n} className="inm" defaultValue={it.n} aria-label="Nome" onBlur={(e) => e.target.value.trim() && e.target.value !== it.n && onPatch(it, { n: e.target.value.trim() })} />
        <button className={`lk ${armed ? 'dg' : ''}`} onClick={onDelete}>{armed ? 'Confirmar exclusão' : 'Excluir'}</button>
      </div>
      <div className="ig">
        <Fld l="Valor estimado (R$)"><input key={it.rev + 'v'} style={{ textAlign: 'right' }} defaultValue={it.v ? centsToInput(it.v) : ''} placeholder="0,00" aria-label="Valor estimado"
          onBlur={(e) => { const v = parseMoney(e.target.value) ?? 0; if (v >= 0 && v !== it.v) onPatch(it, { v }) }} /></Fld>
        <Fld l="Dia do mês"><input key={it.rev + 'd'} type="number" min={1} max={31} defaultValue={it.day ?? ''} placeholder="a definir" aria-label="Dia do mês"
          onBlur={(e) => { const d = e.target.value === '' ? null : Math.max(1, Math.min(31, parseInt(e.target.value) || 1)); if (d !== it.day) onPatch(it, { day: d }) }} /></Fld>
        <Fld l="Se cair em dia sem expediente">{sel('rule', RULES, 'Regra de dia sem expediente')}</Fld>
        <Fld l="Repete">{sel('fr', FREQ, 'Repetição')}</Fld>
        {it.fr === 'p' && <Fld l="Nº de parcelas"><input key={it.rev + 'n'} type="number" min={1} defaultValue={it.np ?? 1} aria-label="Número de parcelas" onBlur={(e) => { const n = Math.max(1, parseInt(e.target.value) || 1); if (n !== it.np) onPatch(it, { np: n }) }} /></Fld>}
        <Fld l="Categoria"><select aria-label="Categoria" value={it.c} onChange={(e) => onPatch(it, { c: e.target.value })}>{catNames.map((n) => <option key={n}>{n}</option>)}</select></Fld>
        <Fld l="Pessoa"><select aria-label="Pessoa" value={it.pe ?? 'Casa'} onChange={(e) => onPatch(it, { pe: e.target.value })}>{PEOPLE.map((n) => <option key={n}>{n}</option>)}</select></Fld>
        <Fld l="Tipo">{sel('t', [['P', 'Pagar'], ['R', 'Receber']], 'Tipo')}</Fld>
        <Fld l="Começa em"><input type="month" aria-label="Começa em" value={it.s ?? ''} onChange={(e) => e.target.value && onPatch(it, { s: e.target.value })} /></Fld>
        <Fld l="Termina em (opcional)"><input type="month" aria-label="Termina em" value={it.e ?? ''} onChange={(e) => onPatch(it, { e: e.target.value })} /></Fld>
      </div>
    </div>
  )
}

/** Itens recorrentes e parâmetros da fatura (`agItems`). */
export function Items() {
  const items = useAgendaItems().data
  const params = useAgendaParams().data
  const cats = useCategories().data ?? []
  const write = useAgendaWrite()
  const [armed, setArmed] = useState<string | null>(null)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(null), 3000)
    return () => clearTimeout(t)
  }, [armed])

  if (!items || !params) return <div className="card"><p className="mut">Carregando…</p></div>
  const patch = (it: AgendaItem, body: Record<string, unknown>) => void write(() => apiFetch(`/agenda/items/${encodeURIComponent(it.id)}`, { method: 'PATCH', body, rev: it.rev }))
  const del = (it: AgendaItem) => {
    if (armed !== it.id) return setArmed(it.id)
    setArmed(null)
    void write(() => apiFetch(`/agenda/items/${encodeURIComponent(it.id)}`, { method: 'DELETE', rev: it.rev }), 'Item excluído.')
  }
  const par = (k: 'close' | 'due', v: string) => {
    const n = Math.max(1, Math.min(31, parseInt(v) || 1))
    if (n !== params[k]) void write(() => apiFetch('/agenda/params', { method: 'PUT', body: { close: params.close, due: params.due, [k]: n }, rev: params.rev }))
  }
  const group = (t: 'R' | 'P', title: string) => {
    const l = items.filter((i) => i.t === t)
    return (
      <>
        <div className="sec"><b>{title} ({l.length})</b></div>
        {l.length ? l.map((it) => <ItemCard key={it.id} it={it} cats={cats} onPatch={patch} armed={armed === it.id} onDelete={() => del(it)} />) : <p className="mut">Nenhum item.</p>}
      </>
    )
  }
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0 }}>Itens recorrentes</h3>
            <p className="mut sm" style={{ margin: '4px 0 0' }}>Itens com borda amarela ainda não têm dia definido e não aparecem no calendário. O valor estimado pode ser mudado a qualquer momento.</p>
          </div>
          <button className="b" onClick={() => void write(() => apiFetch('/agenda/items', { method: 'POST', body: {} }))}><Icon name="plus" /> Novo item</button>
        </div>
        {group('R', 'A receber')}
        {group('P', 'A pagar')}
      </div>
      <div className="card">
        <h3>Fatura do cartão e agenda</h3>
        <div className="row">
          <label>Fatura fecha no dia<input key={params.rev + 'c'} type="number" min={1} max={31} defaultValue={params.close} aria-label="Fatura fecha no dia" onBlur={(e) => par('close', e.target.value)} /></label>
          <label>Fatura vence no dia<input key={params.rev + 'd'} type="number" min={1} max={31} defaultValue={params.due} aria-label="Fatura vence no dia" onBlur={(e) => par('due', e.target.value)} /></label>
        </div>
        <p className="mut sm" style={{ margin: '10px 0 0' }}>Meses anteriores ao início da agenda são tratados como fechados, sem pendências. Valor estimado total dos itens ativos: {formatBRL(items.filter((i) => i.day != null).reduce((s, i) => s + i.v, 0))}.</p>
      </div>
    </>
  )
}
