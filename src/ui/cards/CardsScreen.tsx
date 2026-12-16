'use client'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { accountOf, cardValueAt, chargesAt, isMainCard, MAIN_CARD, type CardAccount } from '@/domain/cards'
import { cardMonthMatch, type CardMatch } from '@/domain/cardmatch'
import { nominalDate, ymf, ymi } from '@/domain/dates'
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
type Accounts = { items: CardAccount[]; rev: number }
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
  const acctQ = useQuery({ queryKey: [...queryKeys.all.cards, 'accounts'], queryFn: () => apiFetch<Accounts>('/cards/accounts') })
  const accts = useMemo(() => acctQ.data?.items ?? [], [acctQ.data])
  const multi = accts.length > 1
  const [view, setView] = useState('')
  const [draft, setDraft] = useState({ nome: '', close: '15', due: '20' })

  const [f, setF] = useState({ s: '', c: '', v: '', total: '', n: '1', d: today, m: false, pe: 'Casa', rw: '', rx: '', cc: MAIN_CARD })
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }))
  const defaultCat = cats.find((c) => c.n === 'Outros')?.n ?? cats[0]?.n ?? ''

  const cards = useMemo(() => cardsQ.data ?? [], [cardsQ.data])
  const inView = (p: Card) => !view || accountOf(p, accts)?.id === view
  const matches = useMemo(() => cardMonthMatch(cards, txs, ym), [cards, txs, ym])
  const charges = useMemo(() => chargesAt(cards, idx).map((z, i) => ({ ...z, m: matches[i] })).filter((z) => !view || accountOf(z.p, accts)?.id === view), [cards, idx, matches, view, accts])
  const total = charges.reduce((s, z) => s + z.p.v, 0)
  const fcc = accts.find((a) => a.id === f.cc) ?? accts[0]
  const chart = useMemo(() => {
    const labels: string[] = [], data: number[] = []
    for (let j = 0; j < 12; j++) {
      const t = ymf(idx + j)
      labels.push(mo(t)); data.push(chargesAt(cards.filter((p) => !view || accountOf(p, accts)?.id === view), idx + j).reduce((s, z) => s + z.p.v, 0) / 100)
    }
    return { type: 'bar' as const, data: { labels, datasets: [{ label: 'Fatura', data, backgroundColor: '#7a4fb0', borderRadius: 4 }] }, options: { plugins: { legend: { display: false } } } }
  }, [cards, idx, view, accts])
  const active = useMemo(
    () => cards.filter(inView).filter((p) => { const st = ymi(p.d); return st <= idx && (p.m ? !p.e || ymi(p.e) >= idx : st + p.n - 1 >= idx) }).sort((a, b) => a.s.localeCompare(b.s)),
    [cards, idx, view, accts],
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
    const body = { s: f.s.trim(), c: cat, d: f.d, pe: f.pe, ...(isMainCard(f.cc) ? {} : { cc: f.cc }), ...(f.m ? { m: true } : { n }), ...((v ?? 0) > 0 ? { v } : { total }), ...(f.rw.trim() ? { rw: f.rw.trim(), ...((rx ?? 0) > 0 ? { rx } : {}) } : {}) }
    const r = await run(() => apiFetch<{ card: CardRow; charges: number }>('/cards', { method: 'POST', body }))
    if (!r) return
    const first = r.card.d
    toast(`${f.m ? 'Mensalidade lançada' : `${n} parcela(s) lançada(s)`}${multi ? ` no ${fcc?.nome}` : ''}. A 1ª entra na fatura de ${mo(first.slice(0, 7))} (vence ${fdt(first)}). Já soma nas despesas, sem lançar de novo.`)
    setF((x) => ({ ...x, s: '', v: '', total: '', n: '1', m: false, rw: '', rx: '' }))
    setPeriod({ year: +first.slice(0, 4), month: +first.slice(5, 7) - 1 })
  }

  const saveAccts = (items: CardAccount[], ok?: string) => run(() => apiFetch<Accounts>('/cards/accounts', { method: 'PUT', body: { items }, rev: acctQ.data?.rev ?? 0 }), ok)
  const editAcct = (a: CardAccount, body: Partial<CardAccount>) => {
    const next = { ...a, ...body }
    if (!next.nome.trim()) return toast('Dê um nome ao cartão.')
    for (const k of ['close', 'due'] as const) if (!(next[k] >= 1 && next[k] <= 31)) return toast('Informe um dia de 1 a 31.')
    void saveAccts(accts.map((x) => (x.id === a.id ? next : x)), 'due' in body ? `Vencimento do ${next.nome}: dia ${next.due}. As cobranças ainda pendentes foram para o novo dia.` : 'Cartão atualizado.')
  }
  const addAcct = async () => {
    const close = parseInt(draft.close), due = parseInt(draft.due)
    if (!draft.nome.trim()) return toast('Dê um nome ao cartão.')
    if (!(close >= 1 && close <= 31 && due >= 1 && due <= 31)) return toast('Fechamento e vencimento devem ser dias de 1 a 31.')
    const r = await saveAccts([...accts, { id: '', nome: draft.nome.trim(), close, due }], 'Cartão adicionado.')
    if (r) setDraft({ nome: '', close: '15', due: '20' })
  }
  const removeAcct = (a: CardAccount) => del.press('acct' + a.id, () => void saveAccts(accts.filter((x) => x.id !== a.id), 'Cartão removido.'))
  const moveChargeDate = (txId: string, d: string) => {
    const rev = txs.find((t) => t.id === txId)?.rev ?? 0
    if (d) void run(() => apiFetch(`/transactions/${encodeURIComponent(txId)}`, { method: 'PATCH', body: { d }, rev }), 'Data da cobrança alterada.')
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
        <h3>Meus cartões</h3>
        <p className="mut sm" style={{ margin: '0 0 8px' }}>Cada cartão tem o seu dia de fechamento e de vencimento. Compra até o fechamento entra na fatura do mês; depois, na do mês seguinte. Mudar o vencimento move as cobranças ainda pendentes do cartão para o novo dia (as já pagas não mudam). Mudar o fechamento vale para compras novas ou para quando você alterar a data da compra.</p>
        <div className="tw"><table data-testid="accounts-table">
          <thead><tr><th>Cartão</th><th>Fecha no dia</th><th>Vence no dia</th><th /></tr></thead>
          <tbody>
            {accts.map((a) => (
              <tr key={a.id}>
                <td><input key={a.nome} defaultValue={a.nome} style={{ minWidth: 160, fontWeight: 700 }} aria-label={`Nome do cartão ${a.nome}`} onBlur={(e) => e.target.value.trim() !== a.nome && editAcct(a, { nome: e.target.value.trim() })} /></td>
                <td><input key={a.close} type="number" min={1} max={31} style={{ width: 72 }} defaultValue={a.close} aria-label={`Dia de fechamento de ${a.nome}`} onBlur={(e) => +e.target.value !== a.close && editAcct(a, { close: +e.target.value })} /></td>
                <td><input key={a.due} type="number" min={1} max={31} style={{ width: 72 }} defaultValue={a.due} aria-label={`Dia de vencimento de ${a.nome}`} onBlur={(e) => +e.target.value !== a.due && editAcct(a, { due: +e.target.value })} /></td>
                <td className="r">{a.id !== MAIN_CARD && <button className={`lk ${del.armed === 'acct' + a.id ? 'dg' : ''}`} onClick={() => removeAcct(a)}>{del.armed === 'acct' + a.id ? 'Confirmar' : 'Remover'}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className="row" style={{ marginTop: 10 }}>
          <label style={{ flex: '2 1 160px' }}>Novo cartão<input placeholder="Ex.: Cartão da Vitória" value={draft.nome} onChange={(e) => setDraft({ ...draft, nome: e.target.value })} /></label>
          <label style={{ flex: '0 1 100px' }}>Fecha no dia<input type="number" min={1} max={31} value={draft.close} onChange={(e) => setDraft({ ...draft, close: e.target.value })} /></label>
          <label style={{ flex: '0 1 100px' }}>Vence no dia<input type="number" min={1} max={31} value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} /></label>
          <button className="b" onClick={() => void addAcct()}>Adicionar cartão</button>
        </div>
      </div>

      <div className="card">
        <h3>Nova compra no cartão</h3>
        <div className="row">
          <label style={{ flex: '2 1 160px' }}>Descrição da compra<input placeholder="Ex.: Celular" value={f.s} onChange={(e) => set('s', e.target.value)} /></label>
          <label>Categoria<select value={f.c || defaultCat} onChange={(e) => set('c', e.target.value)}>{cats.map((c) => <option key={c.id}>{c.n}</option>)}</select></label>
          <label>Valor da parcela<input inputMode="decimal" placeholder="0,00" value={f.v} onChange={(e) => set('v', e.target.value)} /></label>
          <label>Valor total (opcional)<input inputMode="decimal" placeholder="0,00" value={f.total} onChange={(e) => set('total', e.target.value)} /></label>
          <label style={{ flex: '0 1 90px' }}>Parcelas<input type="number" min={1} value={f.n} onChange={(e) => set('n', e.target.value)} /></label>
          {multi && <label>Cartão<select value={fcc?.id ?? MAIN_CARD} onChange={(e) => set('cc', e.target.value)}>{accts.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>}
          <label>Data da compra<input type="date" title={`Compra até o dia ${fcc?.close ?? 15} (fechamento) entra na fatura do mês; depois, na do mês seguinte`} value={f.d} onChange={(e) => set('d', e.target.value)} /></label>
          <label style={{ flex: '0 1 140px', flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={f.m} onChange={(e) => set('m', e.target.checked)} /> Mensalidade</label>
          <label>Pessoa<select value={f.pe} onChange={(e) => set('pe', e.target.value)}>{PEOPLE.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Reembolsável por<input list="rb-people" value={f.rw} onChange={(e) => set('rw', e.target.value)} /><datalist id="rb-people">{(rbQ.data ?? []).map((n) => <option key={n} value={n} />)}</datalist></label>
          <label>Valor dele (parcela)<input inputMode="decimal" placeholder="igual à parcela" value={f.rx} onChange={(e) => set('rx', e.target.value)} /></label>
          <button className="b" onClick={() => void launch()}>Lançar</button>
        </div>
        <p className="mut sm" style={{ margin: '8px 0 0' }}>Cada parcela vira uma despesa no mês dela e entra na soma da categoria. Mensalidade se repete todo mês até você cancelar. Se informar só o total, a parcela é total ÷ nº de parcelas.</p>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="kp"><div><span className="mut">Fatura de {MONTHS[month]} {year}{view && multi ? ` · ${accts.find((a) => a.id === view)?.nome ?? ''}` : ''}</span><b data-testid="card-total">{formatBRL(total)}</b></div></div>
          {multi && <label style={{ flex: '0 1 220px' }}>Mostrar<select value={view} onChange={(e) => setView(e.target.value)} aria-label="Filtrar por cartão"><option value="">Todos os cartões</option>{accts.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>}
        </div>
        {charges.length ? (
          <div className="tw"><table>
            <thead><tr><th>Descrição</th>{multi && <th>Cartão</th>}<th>Parcela</th><th className="r">Valor</th><th>Vence em</th><th>Nas despesas do mês</th></tr></thead>
            <tbody>
              {charges.map(({ p, k, m }) => {
                const row = cards.find((c) => c.id === p.id)!
                const acct = accountOf(p, accts)
                return (
                  <tr key={p.id} data-testid="charge-row">
                    <td>{p.s}{p.n > 1 && <> <span className="mut" title="Total da compra">({formatBRL(p.v * p.n)})</span></>}</td>
                    {multi && <td className="mut">{acct?.nome}</td>}
                    <td className="mut">{p.m ? 'mensal' : p.n === 1 ? 'única' : `${k}/${p.n}`}</td>
                    <td className="r">{formatBRL(p.v)}</td>
                    <td>{m?.k === 'own'
                      ? <input key={m.t.id + m.t.d} type="date" style={{ width: 140 }} defaultValue={m.t.d} aria-label={`Data da cobrança de ${p.s}`} title="Muda a data só desta cobrança" onBlur={(e) => e.target.value && e.target.value !== m.t.d && moveChargeDate(m.t.id, e.target.value)} />
                      : <span className="mut">{fdt(nominalDate(ym, acct?.due ?? 20))}</span>}</td>
                    <td style={{ whiteSpace: 'normal' }}><Why m={m} p={p} ym={ym} armed={count.armed === `cc${p.id}${ym}`} onCount={() => countCharge(row)} onCategory={(id) => moveCategory(id, p)} /></td>
                  </tr>
                )
              })}
              <tr><th>Total</th>{multi && <th />}<th /><th className="r">{formatBRL(total)}</th><th /><th /></tr>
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
            <thead><tr><th>Descrição</th>{multi && <th>Cartão</th>}<th>Data da compra</th><th>Categoria</th><th className="r">Parcela neste mês</th><th>Pessoa</th><th>Andamento</th><th>Nº de parcelas</th><th className="r">A pagar</th><th>Fim</th><th /></tr></thead>
            <tbody>
              {active.map((p) => {
                const st = ymi(p.d), k = Math.max(0, idx - st + 1), left = p.m ? 0 : st + p.n - 1 - Math.max(idx, st) + 1
                const v = cardValueAt(p, idx)
                const row = cards.find((c) => c.id === p.id)!
                return (
                  <tr key={p.id}>
                    <td><input key={row.rev + 's'} style={{ minWidth: 130 }} defaultValue={p.s} aria-label="Descrição" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.s && patch(row, { s: e.target.value.trim() })} /></td>
                    {multi && <td><select aria-label="Cartão da compra" value={accountOf(p, accts)?.id ?? MAIN_CARD} onChange={(e) => patch(row, { cc: e.target.value })}>{accts.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></td>}
                    <td><input key={row.rev + 'pd'} type="date" style={{ width: 140 }} defaultValue={p.pd0 ?? p.d} aria-label="Data da compra" title="Muda a fatura da 1ª cobrança e leva as parcelas já lançadas junto" onBlur={(e) => e.target.value && e.target.value !== (p.pd0 ?? p.d) && patch(row, { pd0: e.target.value })} /></td>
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
