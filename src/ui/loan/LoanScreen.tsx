'use client'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { loanAt } from '@/domain/loan'
import type { Loan } from '@/domain/types'
import { daysInMonth } from '@/domain/dates'
import { formatBRL, parseMoney } from '@/domain/money'
import { ApiError, apiFetch } from '@/ui/api'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { MONTHS, localToday } from '@/ui/format'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { useTwoClick } from '@/ui/useTwoClick'

type Movement = Loan['pag'][number] & { rev: number }
type Lender = { id: string; nome: string; rate: number; principal: number; balance: number; count: number }
type Lenders = { ref: string; rev: number; items: Lender[]; total: { principal: number; balance: number } }
type LoanOut = { ref: string; credor?: { id: string; nome: string }; rate: number; rateRev: number; principal: number; balance: number; aportes: Movement[]; pag: Movement[] }
type Kind = 'aportes' | 'payments'

const parseRate = (t: string) => { const n = Number(t.trim().replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null }

function Table({ kind, rows, onPatch, armed, onDelete }: { kind: Kind; rows: Movement[]; onPatch: (k: Kind, m: Movement, body: Record<string, unknown>) => void; armed: string | null; onDelete: (k: Kind, m: Movement) => void }) {
  if (!rows.length) return <p className="mut">Nenhum registro.</p>
  const sorted = [...rows].sort((a, b) => (a.d < b.d ? -1 : 1))
  return (
    <div className="tw"><table><tbody>
      {sorted.map((x) => (
        <tr key={x.id}>
          <td><input key={x.rev + 'd'} type="date" style={{ width: 140 }} defaultValue={x.d} aria-label="Data do movimento" onBlur={(e) => e.target.value && e.target.value !== x.d && onPatch(kind, x, { d: e.target.value })} /></td>
          <td><input key={x.rev + 's'} style={{ minWidth: 150 }} defaultValue={x.s} aria-label="Observação do movimento" onBlur={(e) => e.target.value !== x.s && onPatch(kind, x, { s: e.target.value })} /></td>
          {kind === 'payments' && (
            <td><select aria-label="Status do pagamento" value={x.ps === 'pend' ? 'pend' : ''} onChange={(e) => onPatch(kind, x, { ps: e.target.value || null })}><option value="">Pago</option><option value="pend">Pendente</option></select></td>
          )}
          <td className="r"><input key={x.rev + 'v'} style={{ width: 120, textAlign: 'right' }} defaultValue={(x.v / 100).toFixed(2).replace('.', ',')} aria-label="Valor do movimento"
            onBlur={(e) => { const v = parseMoney(e.target.value); if (v !== null && v >= 0 && v !== x.v) onPatch(kind, x, { v }) }} /></td>
          <td className="r"><button className={`lk ${armed === x.id ? 'dg' : ''}`} onClick={() => onDelete(kind, x)}>{armed === x.id ? 'Confirmar' : 'Excluir'}</button></td>
        </tr>
      ))}
      <tr><th>Total</th><th /><th className="r">{formatBRL(rows.reduce((s, x) => s + x.v, 0))}</th><th /></tr>
    </tbody></table></div>
  )
}

/** Empréstimos que eu devo (`pEmp`), um ou mais credores: saldo com juros compostos, evolução, novos movimentos e a tabela de aportes e pagamentos. */
export function LoanScreen({ today = localToday() }: { today?: string }) {
  const { toast } = useToast()
  const qc = useQueryClient()
  const { armed, press } = useTwoClick()
  const [kind, setKind] = useState<'a' | 'p'>('a')
  const [date, setDate] = useState(today)
  const [val, setVal] = useState('')
  const [obs, setObs] = useState('')

  const [sel, setSel] = useState('principal')
  const [nl, setNl] = useState({ nome: '', rate: '0,5' })
  const lq = useQuery({ queryKey: [...queryKeys.loan(), 'credores', today], queryFn: () => apiFetch<Lenders>(`/loan/credores?ref=${today}`) })
  const lenders = lq.data
  const cur = lenders?.items.find((l) => l.id === sel) ?? lenders?.items[0]
  const q = useQuery({ queryKey: [...queryKeys.loan(), 'detalhe', sel, today], queryFn: () => apiFetch<LoanOut>(`/loan?ref=${today}&credor=${sel}`), enabled: !!lenders })
  // o 1º credor ainda sem nenhum movimento não tem taxa gravada (404): mostra vazio em vez de erro
  const loan: LoanOut | undefined = q.data ?? (q.error && cur ? { ref: today, rate: cur.rate, rateRev: 0, principal: 0, balance: 0, aportes: [], pag: [] } : undefined)

  const run = async (fn: () => Promise<unknown>, ok?: string): Promise<boolean> => {
    try { await fn(); await qc.invalidateQueries({ queryKey: queryKeys.all.loan }); if (ok) toast(ok); return true }
    catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.'); void qc.invalidateQueries({ queryKey: queryKeys.all.loan }); return false }
  }

  const chart = useMemo(() => {
    if (!loan) return null
    const l: Loan = { rate: loan.rate, aportes: loan.aportes, pag: loan.pag }
    const first = [...loan.aportes].sort((a, b) => (a.d < b.d ? -1 : 1))[0]?.d ?? today
    let y = +first.slice(0, 4), m = +first.slice(5, 7)
    const end = +today.slice(0, 4) * 12 + +today.slice(5, 7)
    const labels: string[] = [], a: number[] = [], b: number[] = []
    while (y * 12 + m <= end) {
      const ref = y * 12 + m === end ? today : `${y}-${String(m).padStart(2, '0')}-${String(daysInMonth(y, m)).padStart(2, '0')}`
      const p = loanAt(l, ref)
      labels.push(`${MONTHS[m - 1].slice(0, 3)}/${String(y).slice(2)}`); a.push(p.principal / 100); b.push(p.balance / 100)
      if (++m > 12) { m = 1; y++ }
    }
    return {
      type: 'line' as const,
      data: { labels, datasets: [
        { label: 'Sem juros', data: a, borderColor: '#2f6fb5', backgroundColor: '#2f6fb5', tension: 0.2 },
        { label: 'Com juros', data: b, borderColor: '#d9583a', backgroundColor: '#d9583a', tension: 0.2 },
      ] },
    }
  }, [loan, today])

  if (lq.error) return <div className="card empty"><h3>Não consegui carregar os empréstimos</h3><p>{(lq.error as Error).message}</p></div>
  if (!loan || !lenders || !cur) return <div className="card"><p className="mut">Carregando…</p></div>

  const add = async () => {
    const v = parseMoney(val)
    if (!date || v === null || !(v > 0)) return toast('Informe data e valor maior que zero.')
    const ok = await run(() => apiFetch(`/loan/${kind === 'a' ? 'aportes' : 'payments'}`, { method: 'POST', body: { d: date, v, s: obs.trim(), ...(sel !== 'principal' ? { cr: sel } : {}) } }), 'Movimento adicionado.')
    if (ok) { setVal(''); setObs('') }
  }
  const patch = (k: Kind, m: Movement, body: Record<string, unknown>) => void run(() => apiFetch(`/loan/${k}/${m.id}`, { method: 'PATCH', body, rev: m.rev }))
  const del = (k: Kind, m: Movement) => press(m.id, () => void run(() => apiFetch(`/loan/${k}/${m.id}`, { method: 'DELETE', rev: m.rev })))
  const setRate = (t: string) => {
    const r = parseRate(t)
    if (r === null) return toast('Taxa inválida.')
    if (r !== loan.rate) void run(() => apiFetch(`/loan/credores/${cur.id}`, { method: 'PATCH', body: { rate: r }, rev: lenders.rev }))
  }
  const rename = (nome: string) => { if (nome.trim() && nome.trim() !== cur.nome) void run(() => apiFetch(`/loan/credores/${cur.id}`, { method: 'PATCH', body: { nome: nome.trim() }, rev: lenders.rev })) }
  const addLender = async () => {
    const rate = parseRate(nl.rate)
    if (!nl.nome.trim()) return toast('Informe o nome de quem emprestou.')
    if (rate === null) return toast('Taxa inválida.')
    try {
      const l = await apiFetch<{ id: string }>('/loan/credores', { method: 'POST', body: { nome: nl.nome.trim(), rate }, rev: lenders.rev })
      await qc.invalidateQueries({ queryKey: queryKeys.all.loan }); setSel(l.id); setNl({ nome: '', rate: '0,5' }); toast('Credor adicionado.')
    } catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.') }
  }
  const removeLender = () => press('rm' + cur.id, async () => { if (await run(() => apiFetch(`/loan/credores/${cur.id}`, { method: 'DELETE', rev: lenders.rev }), 'Credor removido.')) setSel('principal') })

  return (
    <>
      <div className="card">
        <h3>Quem eu devo</h3>
        <div className="tw"><table data-testid="lenders-table">
          <thead><tr><th>Credor</th><th className="r">Taxa ao mês</th><th className="r">Sem juros</th><th className="r">Com juros hoje</th></tr></thead>
          <tbody>
            {lenders.items.map((l) => (
              <tr key={l.id} className="tr" aria-selected={l.id === cur.id} onClick={() => setSel(l.id)} style={l.id === cur.id ? { background: 'var(--ac2)' } : undefined}>
                <td><b>{l.nome}</b></td>
                <td className="r mut">{String(l.rate).replace('.', ',')}%</td>
                <td className="r">{formatBRL(l.principal)}</td>
                <td className={`r ${l.balance > 0 ? 'neg' : 'pos'}`}>{l.balance === 0 && l.count > 0 ? 'Quitado' : formatBRL(l.balance)}</td>
              </tr>
            ))}
            <tr><th>Total</th><th /><th className="r">{formatBRL(lenders.total.principal)}</th><th className="r">{formatBRL(lenders.total.balance)}</th></tr>
          </tbody>
        </table></div>
        <div className="row" style={{ marginTop: 10 }}>
          <label style={{ flex: '2 1 180px' }}>Novo credor<input placeholder="Ex.: Banco, Glauco, minha mãe" value={nl.nome} onChange={(e) => setNl({ ...nl, nome: e.target.value })} /></label>
          <label style={{ flex: '0 1 120px' }}>Taxa ao mês (%)<input value={nl.rate} onChange={(e) => setNl({ ...nl, rate: e.target.value })} /></label>
          <button className="b" onClick={() => void addLender()}>Adicionar credor</button>
        </div>
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label style={{ flex: '0 1 260px' }}>Credor selecionado<input key={cur.id + cur.nome} defaultValue={cur.nome} style={{ fontWeight: 800 }} aria-label="Nome do credor" onBlur={(e) => rename(e.target.value)} /></label>
          {cur.id !== 'principal' && <button className={`lk ${armed === 'rm' + cur.id ? 'dg' : ''}`} title="Só é possível remover um credor sem aportes nem pagamentos" onClick={removeLender}>{armed === 'rm' + cur.id ? 'Confirmar remoção' : 'Remover credor'}</button>}
        </div>
        <p className="mut sm" style={{ margin: '6px 0 0' }}>Clique em um credor da tabela acima para ver e editar os aportes e pagamentos dele.</p>
      </div>
      <section className="card hero">
        <div><span className="mut">Saldo com juros hoje · {cur.nome}</span><div className="big neg" data-testid="loan-balance">{formatBRL(loan.balance)}</div></div>
        <div className="kp">
          <div><span className="mut">Saldo sem juros</span><b data-testid="loan-principal">{formatBRL(loan.principal)}</b></div>
          <div><span className="mut">Juros acumulados</span><b data-testid="loan-interest">{formatBRL(loan.balance - loan.principal)}</b></div>
          <div><span className="mut">Taxa ao mês (%)</span><input key={loan.rateRev} style={{ width: 90 }} defaultValue={String(loan.rate).replace('.', ',')} aria-label="Taxa ao mês" onBlur={(e) => setRate(e.target.value)} /></div>
        </div>
      </section>
      <div className="card"><p className="mut sm" style={{ margin: 0 }}><b>Como calculo:</b> saldo com juros = Σ aportes × (1 + i)<sup>n</sup> − Σ pagamentos × (1 + i)<sup>n</sup>, em que i é a taxa mensal e n é o número de meses completos desde a data de cada movimento até hoje (juros compostos, recalculados mês a mês). O saldo sem juros é aportes menos pagamentos.</p></div>
      <div className="card"><h3>Evolução do saldo</h3>{chart && <ChartCanvas config={chart} label="Evolução do saldo do empréstimo, com e sem juros" />}</div>
      <div className="card">
        <h3>Novo movimento</h3>
        <div className="row">
          <label>Tipo<select value={kind} onChange={(e) => setKind(e.target.value as 'a' | 'p')}><option value="a">Novo empréstimo (aporte)</option><option value="p">Pagamento ou devolução</option></select></label>
          <label>Data<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Valor (R$)<input inputMode="decimal" placeholder="0,00" value={val} onChange={(e) => setVal(e.target.value)} /></label>
          <label style={{ flex: '2 1 160px' }}>Observação<input value={obs} onChange={(e) => setObs(e.target.value)} /></label>
          <button className="b" onClick={() => void add()}>Adicionar</button>
        </div>
      </div>
      <div className="g2">
        <div className="card"><h3>Aportes (o que {cur.nome} emprestou)</h3><Table kind="aportes" rows={loan.aportes} onPatch={patch} armed={armed} onDelete={del} /></div>
        <div className="card"><h3>Pagamentos e devoluções</h3><Table kind="payments" rows={loan.pag} onPatch={patch} armed={armed} onDelete={del} /></div>
      </div>
    </>
  )
}
