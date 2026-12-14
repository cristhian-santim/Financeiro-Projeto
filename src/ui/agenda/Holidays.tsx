'use client'
import { useMemo, useState } from 'react'
import { addDays, easter, effectiveDate, type Rule } from '@/domain/dates'
import { apiFetch } from '@/ui/api'
import { fwd } from '@/ui/format'
import { useAgendaWrite, useHolidays } from './hooks'

const CASES: [string, string, Rule][] = [
  ['15/11/2026 (fechamento da fatura)', '2026-11-15', 'keep'],
  ['20/11/2026, fatura (pagar → próximo dia útil)', '2026-11-20', 'next'],
  ['20/11/2026, Glauco e Fellipe (receber → dia útil anterior)', '2026-11-20', 'prev'],
  ['05/12/2026, salários (receber → dia útil anterior)', '2026-12-05', 'prev'],
]

/** Feriados do ano, feriado local e casos de teste da data efetiva (`agHol`). */
export function Holidays({ initialYear }: { initialYear: number }) {
  const [year, setYear] = useState(initialYear)
  const [d, setD] = useState(`${initialYear}-01-01`)
  const [n, setN] = useState('')
  const q = useHolidays(year)
  const write = useAgendaWrite()
  const cfg = useMemo(() => ({ off: Object.fromEntries((q.data?.holidays ?? []).filter((h) => h.off).map((h) => [h.d, true])), extra: q.data?.extra ?? [] }), [q.data])
  const name = (iso: string) => q.data?.holidays.find((h) => h.d === iso && !h.off)?.n ?? q.data?.extra.find((h) => h.d === iso)?.n ?? null
  if (!q.data) return <div className="card"><p className="mut">Carregando…</p></div>
  const rows = [...q.data.holidays.map((h) => ({ ...h, builtin: true, rev: undefined as number | undefined })), ...q.data.extra.map((h) => ({ d: h.d, n: h.n, f: 0, off: false, builtin: false, rev: h.rev as number | undefined }))].sort((a, b) => (a.d < b.d ? -1 : 1))
  const ea = (y: number) => { const e = easter(y); return `Páscoa ${y}: ${fwd(e)} · Sexta-feira Santa: ${fwd(addDays(e, -2))}` }
  const years = [...new Set([initialYear - 1, initialYear, initialYear + 1, year])].sort()
  return (
    <>
      <div className="card">
        <div className="row">
          <label style={{ flex: '0 1 120px' }}>Ano<select value={year} onChange={(e) => { setYear(+e.target.value); setD(`${e.target.value}-01-01`) }}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
          <p className="mut sm" style={{ flex: '1 1 300px', margin: 0 }}>Feriados nacionais calculados sem internet. Carnaval e Corpus Christi são pontos facultativos e valem como dia não útil bancário; desmarque para tratá-los como dia útil.</p>
        </div>
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Feriado</th><th>Não é dia útil</th><th /></tr></thead>
          <tbody>
            {rows.map((h) => (
              <tr key={`${h.d}${h.builtin}`}>
                <td>{fwd(h.d)}</td>
                <td>{h.n}{h.f ? <> <span className="mut">(facultativo)</span></> : null}</td>
                <td>{h.builtin
                  ? <input type="checkbox" style={{ width: 'auto' }} checked={!h.off} aria-label={`${h.n} não é dia útil`} onChange={(e) => void write(() => apiFetch(`/agenda/holidays/${h.d}/${e.target.checked ? 'enable' : 'disable'}`, { method: 'POST' }))} />
                  : <span className="mut">sempre</span>}</td>
                <td>{!h.builtin && <button className="lk" onClick={() => void write(() => apiFetch(`/agenda/holidays/extra/${h.d}`, { method: 'DELETE', rev: h.rev ?? 0 }), 'Feriado excluído.')}>Excluir</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
      <div className="card">
        <h3>Feriado estadual ou municipal</h3>
        <div className="row">
          <label>Data<input type="date" aria-label="Data do feriado" value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label style={{ flex: '2 1 180px' }}>Nome<input aria-label="Nome do feriado" value={n} onChange={(e) => setN(e.target.value)} /></label>
          <button className="b" onClick={() => { if (!d || !n.trim()) return void write(async () => { throw new Error('Informe data e nome.') }); void write(() => apiFetch('/agenda/holidays/extra', { method: 'POST', body: { d, n: n.trim() } }), 'Feriado adicionado.').then((r) => r && setN('')) }}>Adicionar feriado</button>
        </div>
      </div>
      <div className="card">
        <h3>Casos de teste</h3>
        <div className="tw"><table>
          <thead><tr><th>Caso</th><th>Data nominal</th><th>Data efetiva</th></tr></thead>
          <tbody>{CASES.map(([t, iso, rule]) => <tr key={t + rule}><td style={{ whiteSpace: 'normal' }}>{t}</td><td>{fwd(iso)}{name(iso) ? ` · ${name(iso)}` : ''}</td><td><b>{fwd(effectiveDate(iso, rule, cfg))}</b></td></tr>)}</tbody>
        </table></div>
        <p className="mut sm" style={{ margin: '8px 0 0' }}>{ea(2026)}<br />{ea(2027)}<br />O fechamento da fatura (dia 15) não muda de data: ele só define em qual fatura a compra entra.</p>
      </div>
    </>
  )
}
