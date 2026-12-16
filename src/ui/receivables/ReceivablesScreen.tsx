'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatBRL, parseMoney } from '@/domain/money'
import { ApiError, apiFetch } from '@/ui/api'
import { centsToInput, localToday, MONTHS } from '@/ui/format'
import { useMonth, useYear } from '@/ui/period/PeriodProvider'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { useCategories } from '@/ui/transactions/hooks'
import { useTwoClick } from '@/ui/useTwoClick'

type Item = { id: string; w: string; s: string; v: number; c?: string; m?: boolean; n?: number; k?: string; rev: number }
type PersonSum = { planned: number; received: number }
type RbOut = { items: Item[]; month?: { ym: string; planned: number; received: number; byPerson: Record<string, PersonSum>; year: { planned: number; received: number; byPerson: Record<string, PersonSum> } } }
type Dev = { id: string; w: string; d: string; t: 'e' | 'p'; v: number; s: string; ps?: string; rev: number }

/** A receber (`pReceber`): reembolsos do mês e do ano, itens reembolsáveis e os devedores (Bulhões e outros). */
export function ReceivablesScreen({ today = localToday() }: { today?: string }) {
  const year = useYear()
  const pm = useMonth()
  const month = pm < 0 ? +today.slice(5, 7) - 1 : pm
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`
  const { toast } = useToast()
  const qc = useQueryClient()
  const { armed, press } = useTwoClick()
  const cats = (useCategories().data ?? []).filter((c) => c.t === 'D')

  const rb = useQuery({ queryKey: queryKeys.receivables(ym), queryFn: () => apiFetch<RbOut>(`/receivables?ym=${ym}`) })
  const devsQ = useQuery({ queryKey: queryKeys.devs(), queryFn: () => apiFetch<{ items: Dev[] }>('/devs'), select: (d) => d.items })

  const [rec, setRec] = useState<Record<string, string>>({})
  const [n, setN] = useState({ w: '', s: '', v: '', n: '0', d: `${ym}-01`, k: '' })
  const [dv, setDv] = useState({ w: '', t: 'e', d: today, v: '', s: '' })

  const run = async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | null> => {
    const refresh = () => Promise.all([queryKeys.all.receivables, queryKeys.all.devs, queryKeys.all.transactions, queryKeys.all.summary].map((k) => qc.invalidateQueries({ queryKey: k })))
    try { const r = await fn(); await refresh(); if (ok) toast(ok); return r }
    catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado.'); void refresh(); return null }
  }

  if (!rb.data?.month || !devsQ.data) return <div className="card"><p className="mut">Carregando…</p></div>
  const { items, month: mm } = rb.data
  const persons = Object.keys(mm!.byPerson)
  const devs = devsQ.data

  const receive = async (w: string) => {
    const v = parseMoney(rec[w] ?? defaultReceived(w))
    const item = items.find((i) => i.w === w)
    if (v === null || !(v > 0) || !item) return toast('Informe o valor recebido.')
    const date = ym === today.slice(0, 7) ? today : `${ym}-28`
    const r = await run(() => apiFetch(`/receivables/${item.id}/receive`, { method: 'POST', body: { value: v, date } }), `Recebimento de ${w} registrado.`)
    if (r) setRec((x) => { const { [w]: _gone, ...rest } = x; return rest })
  }
  const defaultReceived = (w: string) => {
    const m = mm!.byPerson[w]
    const falta = Math.max(0, m.planned - m.received)
    return falta ? centsToInput(falta) : ''
  }
  const patch = (it: Item, body: Record<string, unknown>) => void run(() => apiFetch(`/receivables/${it.id}`, { method: 'PATCH', body, rev: it.rev }))
  const add = async () => {
    const v = parseMoney(n.v), parc = parseInt(n.n) || 0
    if (!n.w.trim() || !(v !== null && v > 0)) return toast('Informe a pessoa e o valor.')
    const k = n.k || cats.find((c) => c.n === 'Outros')?.n || cats[0]?.n
    const r = await run(() => apiFetch('/receivables', { method: 'POST', body: { w: n.w.trim(), s: n.s.trim() || n.w.trim(), v, m: parc === 0, n: parc, d: n.d, ...(k ? { k } : {}) } }), 'Item cadastrado.')
    if (r) setN((x) => ({ ...x, w: '', s: '', v: '' }))
  }

  const people = [...new Set(devs.map((x) => x.w))]
  const sal = (w: string) => devs.filter((x) => x.w === w && x.ps !== 'pend').reduce((s, x) => s + (x.t === 'e' ? x.v : -x.v), 0)
  const totalDev = people.reduce((s, w) => s + sal(w), 0)
  const addDev = async () => {
    const v = parseMoney(dv.v)
    if (!dv.w.trim() || !(v !== null && v > 0)) return toast('Informe a pessoa e um valor maior que zero.')
    const r = await run(() => apiFetch('/devs', { method: 'POST', body: { w: dv.w.trim(), d: dv.d, t: dv.t, v, s: dv.s.trim() } }), 'Registro adicionado.')
    if (r) setDv((x) => ({ ...x, v: '', s: '' }))
  }
  const patchDev = (x: Dev, body: Record<string, unknown>) => void run(() => apiFetch(`/devs/${x.id}`, { method: 'PATCH', body, rev: x.rev }))

  return (
    <>
      <div className="card">
        <h3>Reembolsos</h3>
        <p className="mut sm">{MONTHS[month]} {year}: o que cada pessoa deve devolver (previsto) × o que já entrou. O recebimento conta como renda extra. A Visão líquida (em Filtros, no topo) cancela os dois lados e mostra o seu custo real.</p>
        <div className="tw" style={{ marginTop: 8 }}><table data-testid="rb-table">
          <thead><tr><th>Pessoa</th><th className="r">Previsto no mês</th><th className="r">Recebido</th><th className="r">Falta</th><th className="r">Previsto no ano</th><th className="r">Recebido no ano</th><th /></tr></thead>
          <tbody>
            {persons.map((w) => {
              const m = mm!.byPerson[w], y = mm!.year.byPerson[w]
              const falta = Math.max(0, m.planned - m.received)
              return (
                <tr key={w} data-testid="rb-row" data-planned={m.planned}>
                  <td><b>{w}</b></td>
                  <td className="r">{formatBRL(m.planned)}</td><td className="r">{formatBRL(m.received)}</td>
                  <td className={`r ${falta > 0 ? 'neg' : 'pos'}`}>{formatBRL(falta)}</td>
                  <td className="r mut">{formatBRL(y.planned)}</td><td className="r mut">{formatBRL(y.received)}</td>
                  <td className="r">
                    <input style={{ width: 96, textAlign: 'right' }} value={rec[w] ?? defaultReceived(w)} onChange={(e) => setRec((x) => ({ ...x, [w]: e.target.value }))} aria-label="Valor recebido" />{' '}
                    <button className="lk" onClick={() => void receive(w)}>Registrar recebimento</button>
                  </td>
                </tr>
              )
            })}
            <tr><th>Total</th><th className="r">{formatBRL(mm!.planned)}</th><th className="r">{formatBRL(mm!.received)}</th><th className="r">{formatBRL(Math.max(0, mm!.planned - mm!.received))}</th><th className="r">{formatBRL(mm!.year.planned)}</th><th className="r">{formatBRL(mm!.year.received)}</th><th /></tr>
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h3>Itens reembolsáveis</h3>
        <div className="tw"><table><tbody>
          {items.map((r) => (
            <tr key={r.id}>
              <td><input key={r.rev + 'w'} defaultValue={r.w} style={{ width: 110, fontWeight: 700 }} aria-label="Pessoa do item" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.w && patch(r, { w: e.target.value.trim() })} /></td>
              <td><input key={r.rev + 's'} defaultValue={r.s} style={{ minWidth: 140 }} aria-label="Descrição do item" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.s && patch(r, { s: e.target.value.trim() })} /></td>
              <td className="r"><input key={r.rev + 'v'} defaultValue={centsToInput(r.v)} style={{ width: 90, textAlign: 'right' }} aria-label="Valor do item" onBlur={(e) => { const v = parseMoney(e.target.value); if (v === null || v < 0) return toast('Valor inválido.'); if (v !== r.v) patch(r, { v }) }} /></td>
              <td className="mut">{r.c ? 'segue o cartão' : r.m ? 'mensal' : `${r.n} parcelas`}</td>
              <td><select aria-label="Categoria da despesa do item" value={r.k || 'Outros'} onChange={(e) => patch(r, { k: e.target.value })}>{[...new Set([...cats.map((c) => c.n), r.k || 'Outros'])].map((c) => <option key={c}>{c}</option>)}</select></td>
              <td className="r"><button className={`lk ${armed === r.id ? 'dg' : ''}`} onClick={() => press(r.id, () => void run(() => apiFetch(`/receivables/${r.id}`, { method: 'DELETE', rev: r.rev })))}>{armed === r.id ? 'Confirmar' : 'Excluir'}</button></td>
            </tr>
          ))}
        </tbody></table></div>
        <p className="mut sm" style={{ margin: '10px 0 6px' }}>Para uma compra no cartão, informe “Reembolsável por” na aba Cartão. Para algo avulso (como streaming), cadastre aqui:</p>
        <div className="row">
          <label>Pessoa<input list="rb-ppl" value={n.w} onChange={(e) => setN({ ...n, w: e.target.value })} /><datalist id="rb-ppl">{persons.map((p) => <option key={p} value={p} />)}</datalist></label>
          <label style={{ flex: '2 1 160px' }}>Descrição<input value={n.s} onChange={(e) => setN({ ...n, s: e.target.value })} /></label>
          <label>Valor por mês<input inputMode="decimal" value={n.v} onChange={(e) => setN({ ...n, v: e.target.value })} /></label>
          <label style={{ flex: '0 1 90px' }}>Parcelas (0 = mensal)<input type="number" min={0} value={n.n} onChange={(e) => setN({ ...n, n: e.target.value })} /></label>
          <label>1º mês<input type="date" value={n.d} onChange={(e) => setN({ ...n, d: e.target.value })} /></label>
          <label>Categoria da despesa<select value={n.k || cats.find((c) => c.n === 'Outros')?.n || cats[0]?.n || ''} onChange={(e) => setN({ ...n, k: e.target.value })}>{cats.map((c) => <option key={c.id}>{c.n}</option>)}</select></label>
          <button className="b" onClick={() => void add()}>Cadastrar</button>
        </div>
      </div>

      <h3 style={{ margin: '26px 0 12px', fontSize: 17 }}>Quem me deve</h3>
      <div className="card">
        <h3>Novo registro</h3>
        <div className="row">
          <label>Pessoa do registro<input list="dev-ppl" value={dv.w} onChange={(e) => setDv({ ...dv, w: e.target.value })} /><datalist id="dev-ppl">{people.map((p) => <option key={p} value={p} />)}</datalist></label>
          <label>Tipo<select value={dv.t} onChange={(e) => setDv({ ...dv, t: e.target.value })}><option value="e">Emprestei</option><option value="p">Recebi</option></select></label>
          <label>Data<input type="date" value={dv.d} onChange={(e) => setDv({ ...dv, d: e.target.value })} /></label>
          <label>Valor (R$)<input inputMode="decimal" placeholder="0,00" value={dv.v} onChange={(e) => setDv({ ...dv, v: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void addDev()} /></label>
          <label style={{ flex: '2 1 160px' }}>Descrição do registro<input value={dv.s} onChange={(e) => setDv({ ...dv, s: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void addDev()} /></label>
          <button className="b" onClick={() => void addDev()}>Adicionar</button>
        </div>
      </div>
      <div className="card hero"><div><span className="mut">Total a receber</span><div className={`big ${totalDev <= 0 ? 'neg' : ''}`} data-testid="dev-total">{formatBRL(totalDev)}</div></div></div>
      {people.map((w) => {
        const a = devs.filter((x) => x.w === w).sort((x, y) => ((x.d || '9') < (y.d || '9') ? -1 : 1))
        const e = a.filter((x) => x.t === 'e' && x.ps !== 'pend').reduce((s, x) => s + x.v, 0)
        const r = a.filter((x) => x.t === 'p' && x.ps !== 'pend').reduce((s, x) => s + x.v, 0)
        return (
          <div className="card" key={w}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <input key={w} defaultValue={w} aria-label="Nome" style={{ maxWidth: 220, fontWeight: 800 }}
                onBlur={(ev) => { const to = ev.target.value.trim(); if (!to) ev.target.value = w; else if (to !== w) void run(() => apiFetch('/devs/rename', { method: 'POST', body: { from: w, to } })) }} />
              {e - r === 0 && <span className="tag paid" title="Tudo o que foi emprestado já foi devolvido">Quitado</span>}
              <button className={`lk ${armed === 'p' + w ? 'dg' : ''}`} title="Apaga a pessoa e todos os registros dela" onClick={() => press('p' + w, () => void run(async () => { for (const x of a) await apiFetch(`/devs/${x.id}`, { method: 'DELETE', rev: x.rev }) }, `${w} removido(a).`))}>{armed === 'p' + w ? 'Confirmar exclusão da pessoa' : 'Excluir pessoa'}</button>
              <div className="kp">
                <div><span className="mut">Emprestado</span><b>{formatBRL(e)}</b></div>
                <div><span className="mut">Recebido</span><b>{formatBRL(r)}</b></div>
                <div><span className="mut">Falta receber</span><b className={e - r > 0 ? 'neg' : 'pos'}>{formatBRL(e - r)}</b></div>
              </div>
            </div>
            <div className="tw"><table><tbody>
              {a.map((x) => (
                <tr key={x.id}>
                  <td><input key={x.rev + 'd'} type="date" style={{ width: 140 }} defaultValue={x.d} aria-label="Data do registro" onBlur={(ev) => ev.target.value && ev.target.value !== x.d && patchDev(x, { d: ev.target.value })} /></td>
                  <td><input key={x.rev + 's'} style={{ minWidth: 150 }} defaultValue={x.s} aria-label="Descrição do registro salvo" onBlur={(ev) => ev.target.value !== x.s && patchDev(x, { s: ev.target.value })} /></td>
                  <td><select aria-label="Tipo do registro" value={x.t} onChange={(ev) => patchDev(x, { t: ev.target.value })}><option value="e">Emprestei</option><option value="p">Recebi</option></select></td>
                  <td>{x.t === 'p' && <select aria-label="Status do registro" value={x.ps === 'pend' ? 'pend' : ''} onChange={(ev) => patchDev(x, { ps: ev.target.value || null })}><option value="">Recebido</option><option value="pend">Pendente</option></select>}</td>
                  <td className="r"><input key={x.rev + 'v'} className={x.t === 'e' ? 'neg' : 'pos'} style={{ width: 104, textAlign: 'right' }} defaultValue={centsToInput(x.v)} aria-label="Valor do registro" onBlur={(ev) => { const v = parseMoney(ev.target.value); if (v === null || v < 0) return toast('Valor inválido.'); if (v !== x.v) patchDev(x, { v }) }} /></td>
                  <td className="r"><button className={`lk ${armed === x.id ? 'dg' : ''}`} onClick={() => press(x.id, () => void run(() => apiFetch(`/devs/${x.id}`, { method: 'DELETE', rev: x.rev })))}>{armed === x.id ? 'Confirmar' : 'Excluir'}</button></td>
                </tr>
              ))}
            </tbody></table></div>
          </div>
        )
      })}
    </>
  )
}
