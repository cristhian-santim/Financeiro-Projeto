'use client'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { chargesAt, cardValueAt } from '@/domain/cards'
import { cardMonthMatch, type CardMatch } from '@/domain/cardmatch'
import { ymf, ymi } from '@/domain/dates'
import { formatBRL, parseMoney } from '@/domain/money'
import type { Card } from '@/domain/types'
import { ApiError, apiFetch } from '@/ui/api'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { centsToInput, fdt, localToday, MONTHS } from '@/ui/format'
import { PEOPLE } from '@/ui/people'
import { useMonth, usePeriodActions, usePerson, useYear } from '@/ui/period/PeriodProvider'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { NO_FILTERS, useCategories, useTransactions } from '@/ui/transactions/hooks'
import { useTwoClick } from '@/ui/useTwoClick'

type CardRow = Card & { rev: number }
const mo = (ym: string) => `${MONTHS[+ym.slice(5) - 1].slice(0, 3)}/${ym.slice(2, 4)}`

function Why({ m, p, ym, armed, onCount, onCategory }: { m: CardMatch; p: Card; ym: string; armed: boolean; onCount: () => void; onCategory: (id: string) => void }) {
  if (!m) {
    return (
      <>
        <span className="tag soon" title="Não achei um lançamento com este valor neste mês. Pode estar somada dentro de outro lançamento.">Sem lançamento próprio</span>{' '}
        <button className={`lk ${armed ? 'dg' : ''}`} title="Cria um lançamento de cartão com esta cobrança. Se o valor já estiver dentro de outro lançamento do mês, ele será contado em dobro." onClick={onCount}>
          {armed ? 'Confirmar (pode contar em dobro)' : 'Contar nas despesas'}
        </button>
      </>
    )
  }
  if (m.k === 'own') return <span className="tag paid">Lançamento de cartão</span>
  if (m.k === 'item') {
    return (
      <>
        <span className="tag">Já contada em “{m.t.s}”</span>
        {m.t.c !== p.c && <button className="lk" onClick={() => onCategory(m.t.id)}>Usar a categoria {p.c}</button>}
      </>
    )
  }
  return <span className="tag">Somada em “{m.t.s}” ({formatBRL(m.t.v)})</span>
}

/** Cartão (`pCartao`): nova compra, fatura do mês (onde cada cobrança está nas despesas), 12 meses à frente e compras em andamento. */
export function CardsScreen({ today = localToday() }: { today?: string }) {
  const year = useYear()
  const pm = useMonth()
  const person = usePerson()
  const setPeriod = usePeriodActions()
  const month = pm < 0 ? +today.slice(5, 7) - 1 : pm
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`
  const idx = ymi(ym)
  const { toast } = useToast()
  const qc = useQueryClient()
  const del = useTwoClick(3000)
  const count = useTwoClick(5000)
  const cats = (useCategories().data ?? []).filter((c) => c.t === 'D')
  const cardsQ = useQuery({ queryKey: queryKeys.cards(), queryFn: () => apiFetch<{ items: CardRow[] }>('/cards'), select: (d) => d.items })
  const rbQ = useQuery({ queryKey: queryKeys.receivables(), queryFn: () => apiFetch<{ items: { w: string }[] }>('/receivables'), select: (d) => [...new Set(d.items.map((r) => r.w))] })
  const { items: txs } = useTransactions(year, month, '', NO_FILTERS)

  const [f, setF] = useState({ s: '', c: '', v: '', total: '', n: '1', d: today, m: false, pe: 'Casa', rw: '', rx: '' })
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }))
  const defaultCat = cats.find((c) => c.n === 'Outros')?.n ?? cats[0]?.n ?? ''

  const cards = useMemo(() => cardsQ.data ?? [], [cardsQ.data])
  const charges = useMemo(() => chargesAt(cards, idx), [cards, idx])
  const matches = useMemo(() => cardMonthMatch(cards, txs, ym), [cards, txs, ym])
  const total = charges.reduce((s, z) => s + z.p.v, 0)
  const chart = useMemo(() => {
    const labels: string[] = [], data: number[] = []
    for (let j = 0; j < 12; j++) {
      const t = ymf(idx + j)
      labels.push(mo(t)); data.push(chargesAt(cards, idx + j).reduce((s, z) => s + z.p.v, 0) / 100)
    }
    return { type: 'bar' as const, data: { labels, datasets: [{ label: 'Fatura', data, backgroundColor: '#7a4fb0', borderRadius: 4 }] }, options: { plugins: { legend: { display: false } } } }
  }, [cards, idx])
  const active = useMemo(
    () => cards.filter((p) => { const st = ymi(p.d); return st <= idx && (p.m ? !p.e || ymi(p.e) >= idx : st + p.n - 1 >= idx) }).sort((a, b) => a.s.localeCompare(b.s)),
    [cards, idx],
  )

  const run = async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | null> => {
    const refresh = () => Promise.all([queryKeys.all.cards, queryKeys.all.transactions, queryKeys.all.summary, queryKeys.all.agenda, queryKeys.all.receivables].map((k) => qc.invalidateQueries({ queryKey: k })))
    try { const r = await fn(); await refresh(); if (ok) toast(ok); return r }
    catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.'); void refresh(); return null }
  }

  const launch = async () => {
    const n = f.m ? 0 : Math.max(1, parseInt(f.n) || 1)
    const v = parseMoney(f.v), total = parseMoney(f.total)
    const cat = f.c || defaultCat
    if (!f.s.trim() || !f.d || !cat || !((v ?? 0) > 0 || (total ?? 0) > 0)) return toast('Informe descrição, valor, categoria e a data da compra.')
    const rx = parseMoney(f.rx)
    const body = { s: f.s.trim(), c: cat, d: f.d, pe: f.pe, ...(f.m ? { m: true } : { n }), ...((v ?? 0) > 0 ? { v } : { total }), ...(f.rw.trim() ? { rw: f.rw.trim(), ...((rx ?? 0) > 0 ? { rx } : {}) } : {}) }
    const r = await run(() => apiFetch<{ card: CardRow; charges: number }>('/cards', { method: 'POST', body }))
    if (!r) return
    const first = r.card.d
    toast(`${f.m ? 'Mensalidade lançada' : `${n} parcela(s) lançada(s)`}. A 1ª entra na fatura de ${mo(first.slice(0, 7))} (vence ${fdt(first)}). Já soma nas despesas, sem lançar de novo.`)
    setF((x) => ({ ...x, s: '', v: '', total: '', n: '1', m: false, rw: '', rx: '' }))
    setPeriod({ year: +first.slice(0, 4), month: +first.slice(5, 7) - 1 })
  }

  const patch = (p: CardRow, body: Record<string, unknown>) => void run(() => apiFetch(`/cards/${p.id}`, { method: 'PATCH', body, rev: p.rev }))
  const price = (p: CardRow, text: string) => {
    const v = parseMoney(text)
    if (v === null || !(v > 0)) return toast('Valor inválido.')
    if (v !== cardValueAt(p, idx)) void run(() => apiFetch(`/cards/${p.id}/price`, { method: 'POST', body: { value: v, from: ym } }), `Novo valor (${formatBRL(v)}) vale a partir de ${mo(ym)}. Os meses anteriores não mudam.`)
  }
  const installments = (p: CardRow, text: string) => {
    const n = parseInt(text)
    if (!(n >= 1)) return toast('Número de parcelas inválido.')
    if (n !== p.n) void run(() => apiFetch(`/cards/${p.id}/installments`, { method: 'POST', body: { n } }))
  }
  const remove = (p: CardRow) => del.press(p.id, () => void run(() => apiFetch(`/cards/${p.id}`, { method: 'DELETE', rev: p.rev }), 'Compra excluída, com as parcelas lançadas dela.'))
  const end = (p: CardRow) => void run(() => apiFetch(`/cards/${p.id}`, { method: 'PATCH', body: { e: ym }, rev: p.rev }), `Mensalidade encerrada em ${MONTHS[month]}.`)
  const countCharge = (p: Card) => count.press(`cc${p.id}${ym}`, () => void run(() => apiFetch(`/cards/${p.id}/count`, { method: 'POST', body: { ym } }), `Cobrança contada nas despesas de ${MONTHS[month]}.`))
  const moveCategory = (txId: string, p: Card) => void run(() => apiFetch(`/transactions/${encodeURIComponent(txId)}`, { method: 'PATCH', body: { c: p.c, dv: null }, rev: txs.find((t) => t.id === txId)?.rev ?? 0 }), `Lançamento movido para ${p.c}.`)

  return (
    <>
      <div className="card">
        <h3>Nova compra no cartão</h3>
        <div className="row">
          <label style={{ flex: '2 1 160px' }}>Descrição da compra<input placeholder="Ex.: Celular" value={f.s} onChange={(e) => set('s', e.target.value)} /></label>
          <label>Categoria<select value={f.c || defaultCat} onChange={(e) => set('c', e.target.value)}>{cats.map((c) => <option key={c.id}>{c.n}</option>)}</select></label>
          <label>Valor da parcela<input inputMode="decimal" placeholder="0,00" value={f.v} onChange={(e) => set('v', e.target.value)} /></label>
          <label>Valor total (opcional)<input inputMode="decimal" placeholder="0,00" value={f.total} onChange={(e) => set('total', e.target.value)} /></label>
          <label style={{ flex: '0 1 90px' }}>Parcelas<input type="number" min={1} value={f.n} onChange={(e) => set('n', e.target.value)} /></label>
          <label>Data da compra<input type="date" title="Compra até o dia de fechamento entra na fatura do mês; depois, na do mês seguinte" value={f.d} onChange={(e) => set('d', e.target.value)} /></label>
          <label style={{ flex: '0 1 140px', flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={f.m} onChange={(e) => set('m', e.target.checked)} /> Mensalidade</label>
          <label>Pessoa<select value={f.pe} onChange={(e) => set('pe', e.target.value)}>{PEOPLE.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Reembolsável por<input list="rb-people" value={f.rw} onChange={(e) => set('rw', e.target.value)} /><datalist id="rb-people">{(rbQ.data ?? []).map((n) => <option key={n} value={n} />)}</datalist></label>
          <label>Valor dele (parcela)<input inputMode="decimal" placeholder="igual à parcela" value={f.rx} onChange={(e) => set('rx', e.target.value)} /></label>
          <button className="b" onClick={() => void launch()}>Lançar</button>
        </div>
        <p className="mut sm" style={{ margin: '8px 0 0' }}>Cada parcela vira uma despesa no mês dela e entra na soma da categoria. Mensalidade se repete todo mês até você cancelar. Se informar só o total, a parcela é total ÷ nº de parcelas.</p>
      </div>

      <div className="card">
        <div className="row"><div className="kp"><div><span className="mut">Fatura de {MONTHS[month]} {year}</span><b data-testid="card-total">{formatBRL(total)}</b></div></div></div>
        {charges.length ? (
          <div className="tw"><table>
            <thead><tr><th>Descrição</th><th>Parcela</th><th className="r">Valor</th><th>Nas despesas do mês</th></tr></thead>
            <tbody>
              {charges.map(({ p, k }, i) => {
                const row = cards.find((c) => c.id === p.id)!
                return (
                  <tr key={p.id} data-testid="charge-row">
                    <td>{p.s}{p.n > 1 && <> <span className="mut" title="Total da compra">({formatBRL(p.v * p.n)})</span></>}</td>
                    <td className="mut">{p.m ? 'mensal' : p.n === 1 ? 'única' : `${k}/${p.n}`}</td>
                    <td className="r">{formatBRL(p.v)}</td>
                    <td style={{ whiteSpace: 'normal' }}><Why m={matches[i]} p={p} ym={ym} armed={count.armed === `cc${p.id}${ym}`} onCount={() => countCharge(row)} onCategory={(id) => moveCategory(id, p)} /></td>
                  </tr>
                )
              })}
              <tr><th>Total</th><th /><th className="r">{formatBRL(total)}</th><th /></tr>
            </tbody>
          </table></div>
        ) : <p className="mut">Nada no cartão neste mês.</p>}
        <p className="mut sm" style={{ margin: '12px 0 0' }}>Cada item desta fatura já é uma despesa do mês, com a categoria da compra (veja em Lançamentos). Se uma cobrança aparecer como “Sem lançamento próprio”, não achei um lançamento com esse valor: confira em Lançamentos e, se ela não estiver contada, use Contar nas despesas.</p>
      </div>

      <div className="card"><h3>Fatura prevista, próximos 12 meses</h3><ChartCanvas config={chart} label="Fatura prevista do cartão nos próximos 12 meses" /></div>

      <div className="card">
        <h3>Compras em andamento</h3>
        {active.length ? (
          <div className="tw"><table>
            <thead><tr><th>Descrição</th><th>Categoria</th><th className="r">Parcela neste mês</th><th>Pessoa</th><th>Andamento</th><th>Nº de parcelas</th><th className="r">A pagar</th><th>Fim</th><th /></tr></thead>
            <tbody>
              {active.map((p) => {
                const st = ymi(p.d), k = Math.max(0, idx - st + 1), left = p.m ? 0 : st + p.n - 1 - Math.max(idx, st) + 1
                const v = cardValueAt(p, idx)
                const row = cards.find((c) => c.id === p.id)!
                return (
                  <tr key={p.id}>
                    <td><input key={row.rev + 's'} style={{ minWidth: 130 }} defaultValue={p.s} aria-label="Descrição" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.s && patch(row, { s: e.target.value.trim() })} /></td>
                    <td><select aria-label="Categoria" value={p.c} onChange={(e) => patch(row, { c: e.target.value })}>{[...new Set([...cats.map((c) => c.n), p.c])].map((n) => <option key={n}>{n}</option>)}</select></td>
                    <td className="r"><input key={row.rev + 'v' + v} style={{ width: 90, textAlign: 'right' }} defaultValue={centsToInput(v)} aria-label="Valor da parcela a partir deste mês" title={`Vale a partir de ${mo(ym)}. Os meses anteriores não mudam.`} onBlur={(e) => price(row, e.target.value)} /></td>
                    <td><select aria-label="Pessoa" value={p.pe || 'Casa'} onChange={(e) => patch(row, { pe: e.target.value })}>{PEOPLE.map((n) => <option key={n}>{n}</option>)}</select></td>
                    <td style={{ minWidth: 110 }}>{p.m ? <span className="mut">mensal</span> : <><b>{Math.min(k, p.n)}/{p.n}</b><div className="bar"><i style={{ width: `${Math.min(100, Math.round((Math.min(k, p.n) / p.n) * 100))}%` }} /></div></>}</td>
                    <td>{p.m ? <span className="mut">—</span> : <input key={row.rev + 'n'} type="number" min={1} style={{ width: 72 }} defaultValue={p.n} aria-label="Nº de parcelas" onBlur={(e) => installments(row, e.target.value)} />}</td>
                    <td className="r">{p.m ? '—' : formatBRL(v * left)}</td>
                    <td className="mut">{p.m ? (p.e ? mo(p.e) : 'sem fim') : mo(ymf(st + p.n - 1))}</td>
                    <td className="r">
                      {p.m && !p.e && <button className="lk" onClick={() => end(row)}>Cancelar</button>}
                      <button className={`lk ${del.armed === p.id ? 'dg' : ''}`} title="Exclui a compra de todos os meses, inclusive dos anteriores. Para encerrar uma assinatura, use Cancelar." onClick={() => remove(row)}>
                        {del.armed === p.id ? 'Confirmar exclusão total' : 'Excluir'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        ) : <p className="mut">Nenhuma compra em andamento.</p>}
      </div>
    </>
  )
}
