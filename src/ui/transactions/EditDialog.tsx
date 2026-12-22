'use client'
import { useEffect, useState } from 'react'
import { firstChargeDate, accountOf, MAIN_CARD, type CardAccount } from '@/domain/cards'
import { parseMoney } from '@/domain/money'
import { centsToInput, fdt, MONTHS } from '@/ui/format'
import { PEOPLE } from '@/ui/people'
import { Icon } from '@/ui/shell/Icon'
import type { CategoryRow, TxRow } from './hooks'

export type Prefill = Partial<{ t: 'R' | 'D'; d: string; s: string; c: string; v: string; pe: string; fp: string; cc: string }>
type Ps = 'paid' | 'pend' | 'part' | 'cancel'
type Form = { t: 'R' | 'D'; v: string; s: string; d: string; c: string; nc: string; pe: string; fp: string; ps: Ps; pd: string; pv: string; nt: string; cc: string }

type Props = {
  /** Lançamento em edição; `null` = novo. */
  row: TxRow | null
  prefill?: Prefill
  defaultDate: string
  categories: CategoryRow[]
  today: string
  notify: (message: string) => void
  onClose: () => void
  onCreate: (input: Record<string, unknown>) => Promise<TxRow | null>
  onUpdate: (row: TxRow, patch: Record<string, unknown>) => Promise<TxRow | null>
  onDuplicate: (row: TxRow) => void
  onDelete: (row: TxRow) => void
  ensureCategory: (n: string, t: 'R' | 'D') => Promise<void>
  /** Cartões cadastrados (fechamento e vencimento de cada um). */
  accounts?: CardAccount[]
  /** Cria a compra no cartão; devolve a data da 1ª cobrança (ou null se falhar). */
  onCard?: (input: Record<string, unknown>) => Promise<{ d: string } | null>
}

const initial = (row: TxRow | null, pre: Prefill | undefined, defaultDate: string): Form => {
  const base: Form = row
    ? { t: row.t, v: centsToInput(row.v), s: row.s, d: row.d, c: row.c, nc: '', pe: row.pe || 'Casa', fp: row.fp || '', ps: (row.ps ?? 'paid') as Ps, pd: row.pd || '', pv: row.pv ? centsToInput(row.pv) : '', nt: row.nt || '', cc: MAIN_CARD }
    : { t: 'D', v: '', s: '', d: defaultDate, c: '', nc: '', pe: 'Casa', fp: '', ps: 'paid', pd: '', pv: '', nt: '', cc: MAIN_CARD }
  return { ...base, ...(pre ?? {}) }
}

/** Painel lateral para criar/editar (o `drw` do app antigo). */
export function EditDialog({ row, prefill, defaultDate, categories, today, notify, onClose, onCreate, onUpdate, onDuplicate, onDelete, ensureCategory, accounts = [], onCard }: Props) {
  const [f, setF] = useState<Form>(() => initial(row, prefill, defaultDate))
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<Form>) => setF((o) => ({ ...o, ...p }))
  const R = f.t === 'R'
  // despesa nova no crédito não é um lançamento solto: entra na fatura do cartão (mês do vencimento)
  const toCard = !row && !!onCard && f.t === 'D' && f.fp === 'crédito'
  const acct = toCard ? accountOf({ cc: f.cc }, accounts) : undefined
  const first = acct && f.d ? firstChargeDate(f.d, acct.close, acct.due) : ''
  const names = categories.filter((c) => c.t === f.t).map((c) => c.n)
  if (f.c && f.c !== '__new' && !names.includes(f.c)) names.push(f.c)

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  // categoria padrão do tipo, quando o campo está vazio ou deixou de existir ao trocar despesa/receita
  useEffect(() => {
    if (f.c === '__new') return
    if (!names.includes(f.c)) set({ c: names[0] ?? '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.t, categories])

  async function save(again = false) {
    if (busy) return
    const v = parseMoney(f.v)
    if (!f.d) return notify('Informe a data.')
    if (v === null || !(v > 0)) return notify('Informe um valor maior que zero.')
    let c = f.c
    if (c === '__new') {
      c = f.nc.trim()
      if (!c) return notify('Dê um nome à nova categoria.')
    }
    if (!c) return notify('Escolha uma categoria.')
    if (toCard && !f.s.trim()) return notify('Descreva a compra no cartão.')
    const pv = parseMoney(f.pv)
    if (f.ps === 'part' && !(pv !== null && pv > 0 && pv < v)) return notify('No pagamento parcial, informe quanto já foi pago (menos que o valor total).')
    setBusy(true)
    try {
      if (f.c === '__new' && !categories.some((x) => x.t === f.t && x.n === c)) await ensureCategory(c, f.t)
      if (toCard) {
        const r = await onCard!({ s: f.s.trim(), c, v, d: f.d, pe: f.pe || 'Casa', n: 1, ...(f.cc !== MAIN_CARD ? { cc: f.cc } : {}) })
        if (!r) return
        notify(`Lançado no cartão: entra na fatura de ${MONTHS[+r.d.slice(5, 7) - 1].toLowerCase()} (vence ${fdt(r.d)}).`)
        if (again) setF(initial(null, { t: f.t, fp: 'crédito', cc: f.cc }, defaultDate))
        else onClose()
        return
      }
      const nt = f.nt.trim()
      const common = { t: f.t, d: f.d, s: f.s.trim(), c, v, pe: f.pe || 'Casa', fp: f.fp }
      // porta do applyPs: pago limpa status e valor parcial; parcial guarda o valor pago; pendente limpa a data de pagamento; cancelado só marca
      const ps =
        f.ps === 'paid' ? { ps: null, pv: null, ...(f.pd ? { pd: f.pd } : row && !row.pd ? { pd: today } : {}) }
        : f.ps === 'part' ? { ps: 'part', pv, ...(f.pd ? { pd: f.pd } : {}) }
        : f.ps === 'pend' ? { ps: 'pend', pv: null, pd: null }
        : { ps: 'cancel', pv: null }
      if (row) {
        const patch: Record<string, unknown> = { ...common, nt: nt || null, ...ps }
        if (row.d !== f.d && row.sd) patch.sd = null
        if (row.dv) patch.dv = null
        if (await onUpdate(row, patch)) { notify('Alterações salvas.'); onClose() }
      } else {
        const created = await onCreate({ ...common, ...(nt ? { nt } : {}), ...(f.ps === 'paid' ? (f.pd ? { pd: f.pd } : {}) : Object.fromEntries(Object.entries(ps).filter(([, x]) => x !== null))) })
        if (!created) return
        if (again) setF(initial(null, { t: f.t }, defaultDate))
        else onClose()
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setBusy(false)
    }
  }

  const title = row ? 'Editar lançamento' : 'Novo lançamento'
  return (
    <>
      <div id="dscrim" className="open" onClick={onClose} />
      <aside id="drw" className="open" role="dialog" aria-label={title} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save() }}>
        <div className="dh"><h3>{title}</h3><button className="ib" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button></div>
        <div className="db">
          <div className="seg full">
            <button className={f.t === 'D' ? 'on' : ''} onClick={() => set({ t: 'D' })}>Despesa</button>
            <button className={f.t === 'R' ? 'on' : ''} onClick={() => set({ t: 'R' })}>Receita</button>
          </div>
          <label>Valor (R$)<input className="bigin" inputMode="decimal" placeholder="0,00" value={f.v} onChange={(e) => set({ v: e.target.value })} autoFocus /></label>
          <label>Descrição<input list="dsug" value={f.s} placeholder="Ex.: Mercado" onChange={(e) => set({ s: e.target.value })} /></label>
          <div className="two">
            <label>Data<input type="date" value={f.d} onChange={(e) => set({ d: e.target.value })} /></label>
            <label>Categoria
              <select value={f.c} onChange={(e) => set({ c: e.target.value })}>
                {names.map((n) => <option key={n} value={n}>{n}</option>)}
                <option value="__new">+ Nova categoria…</option>
              </select>
            </label>
          </div>
          {f.c === '__new' && <label>Nome da nova categoria<input value={f.nc} onChange={(e) => set({ nc: e.target.value })} /></label>}
          <div className="two">
            <label>Pessoa<select value={f.pe} onChange={(e) => set({ pe: e.target.value })}>{PEOPLE.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>Forma de pagamento
              <select value={f.fp} onChange={(e) => set({ fp: e.target.value })}>
                {[['', '—'], ['dinheiro', 'Dinheiro'], ['débito', 'Débito'], ['crédito', 'Crédito']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </label>
          </div>
          {toCard && (
            <>
              {accounts.length > 1 && <label>Cartão<select value={acct?.id ?? MAIN_CARD} onChange={(e) => set({ cc: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>}
              <div className="infobox">
                Compra no cartão{acct && accounts.length > 1 ? ` (${acct.nome})` : ''}: o gasto entra na fatura{first ? <> de <b>{MONTHS[+first.slice(5, 7) - 1].toLowerCase()}</b>, que vence em <b>{fdt(first)}</b></> : ''}, e é nessa data que ele conta nas despesas. A data da compra ({fdt(f.d)}) fica registrada em Cartão. {acct ? `Fechamento dia ${acct.close}.` : ''}
              </div>
            </>
          )}
          {!toCard && <label>Status
            <select value={f.ps} onChange={(e) => set({ ps: e.target.value as Ps })}>
              <option value="paid">{R ? 'Recebido' : 'Pago'}</option><option value="pend">Pendente</option><option value="part">Parcial</option><option value="cancel">Cancelado</option>
            </select>
          </label>}
          {!toCard && (f.ps === 'paid' || f.ps === 'part') && (
            <div className="two">
              <label>{R ? 'Recebido em' : 'Pago em'}<input type="date" value={f.pd} onChange={(e) => set({ pd: e.target.value })} /></label>
              {f.ps === 'part' && <label>Valor já {R ? 'recebido' : 'pago'}<input inputMode="decimal" value={f.pv} onChange={(e) => set({ pv: e.target.value })} /></label>}
            </div>
          )}
          {!toCard && <label>Observação<textarea rows={2} placeholder="Opcional" value={f.nt} onChange={(e) => set({ nt: e.target.value })} /></label>}
          {row && (row.it || row.hc || row.sd || row.dv) ? (
            <div className="infobox">
              Veio da planilha{row.it ? <>. Item original: <b>{row.it}</b></> : null}{row.hc ? <>. Categoria no histórico: <b>{row.hc}</b></> : null}
              {row.sd ? '. A data é simbólica (a planilha não tinha a data real), edite se souber.' : ''}
              {row.dv ? ' Este lançamento está em Divergências a revisar (Ajustes › Conciliação).' : ''}
            </div>
          ) : null}
        </div>
        <div className="df">
          <button className="b" disabled={busy} onClick={() => void save()}>{row ? 'Salvar alterações' : 'Adicionar'}</button>
          {row ? (
            <>
              <button className="b s" onClick={() => onDuplicate(row)}><Icon name="copy" /> Duplicar</button>
              <button className="b s dng" onClick={() => { onDelete(row); onClose() }}><Icon name="trash" /> Excluir</button>
            </>
          ) : (
            <button className="b s" disabled={busy} onClick={() => void save(true)}>Adicionar e criar outro</button>
          )}
        </div>
      </aside>
    </>
  )
}
