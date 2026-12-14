'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { formatBRL } from '@/domain/money'
import { apiFetch } from '@/ui/api'
import { Doughnut } from '@/ui/charts/Doughnut'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { MONTHS, localToday } from '@/ui/format'
import { useMonth, usePerson, useYear } from '@/ui/period/PeriodProvider'
import { periodRange } from '@/ui/period/range'
import { queryKeys } from '@/ui/queryKeys'
import type { TxRow } from '@/ui/transactions/hooks'
import { Delta, Kpi } from './Kpi'
import { pct, useColors, useSummary, useYearSummary } from './hooks'

/** Início (`pHome`): saldo, receitas, despesas, falta pagar, atenção, para onde foi o dinheiro, ano e últimos lançamentos. */
export function HomeScreen({ today = localToday() }: { today?: string }) {
  const year = useYear()
  const month = useMonth()
  const person = usePerson()
  const { data: s } = useSummary()
  const yearly = useYearSummary()
  const colors = useColors()
  const ym = month >= 0 ? `${year}-${String(month + 1).padStart(2, '0')}` : today.slice(0, 7)

  const recent = useQuery({
    queryKey: queryKeys.transactions({ recent: 6, year, month, person }),
    queryFn: () => {
      const { from, to } = periodRange(year, month)
      const q = new URLSearchParams({ from, to, limit: '6', ...(person ? { person } : {}) })
      return apiFetch<{ items: TxRow[] }>(`/transactions?${q}`)
    },
  })

  const barConfig = useMemo(() => {
    const m = yearly.data?.monthly
    if (!m) return null
    return {
      type: 'bar' as const,
      data: {
        labels: MONTHS.map((n) => n.slice(0, 3)),
        datasets: [
          { label: 'Receitas', data: m.R.map((v) => v / 100), backgroundColor: '#17a077', borderRadius: 4 },
          { label: 'Despesas', data: m.D.map((v) => v / 100), backgroundColor: '#e0583c', borderRadius: 4 },
        ],
      },
    }
  }, [yearly.data])

  if (!s) return <div className="card"><p className="mut">Carregando…</p></div>
  const { R, D } = s.totals
  const ps = s.payStat
  const falta = Math.max(0, ps.dp - ps.dg)
  const paidPct = ps.dp ? Math.round((ps.dg / ps.dp) * 100) : 100
  const dR = s.prev && s.prev.R ? pct(R - s.prev.R, s.prev.R) : null
  const dD = s.prev && s.prev.D ? pct(D - s.prev.D, s.prev.D) : null
  const late = ps.late + ps.rlate
  const top = s.byCategory.D

  return (
    <>
      <div className="kpis">
        <Kpi id="saldo" main label="Saldo do período" value={formatBRL(R - D)} tone={R - D < 0 ? 'neg' : 'pos'}><span className="mut" style={{ fontSize: 12 }}>receitas menos despesas</span></Kpi>
        <Kpi id="receitas" label="Receitas" value={formatBRL(R)}><Delta pct={dR} /></Kpi>
        <Kpi id="despesas" label="Despesas" value={formatBRL(D)}><Delta pct={dD} inverse /></Kpi>
        <Kpi id="falta" label="Falta pagar" value={formatBRL(falta)} tone={falta > 0 ? 'neg' : 'pos'}>
          <div className="bar"><i style={{ width: `${Math.min(100, paidPct)}%` }} /></div>
          <span className="mut" style={{ fontSize: 12 }}>{paidPct}% das contas de {MONTHS[+ym.slice(5) - 1]} pagas</span>
        </Kpi>
      </div>

      <div className="g2">
        <div className="card">
          <h3>O que precisa da sua atenção</h3>
          {late > 0 ? (
            <div className="att late"><i /><span>Há vencimento(s) atrasado(s), somando <b>{formatBRL(late)}</b></span><Link className="lk" href="/agenda">Ver agenda</Link></div>
          ) : <p className="mut" style={{ margin: 0 }}>Tudo em dia. Nenhum vencimento atrasado nem pendência.</p>}
        </div>
        <div className="card">
          <h3>Para onde foi o dinheiro</h3>
          {D > 0 ? (
            <div className="dnw">
              <Doughnut data={top} colors={colors} label="Despesas por categoria" />
              <div className="lgd">
                {top.slice(0, 8).map(([n, v]) => (
                  <div key={n}><i style={{ background: colors.get(n) ?? '#8a948e' }} /><span>{n}</span><b>{pct(v, D)}%</b><span className="mut">{formatBRL(v)}</span></div>
                ))}
                {top.length > 8 && <div className="mut"><span>+ {top.length - 8} outras categorias</span></div>}
              </div>
            </div>
          ) : <p className="mut">Sem despesas neste período.</p>}
        </div>
      </div>

      <div className="g2">
        <div className="card"><h3>Receitas e despesas em {year}</h3>{barConfig ? <ChartCanvas config={barConfig} label={`Receitas e despesas por mês em ${year}`} /> : null}</div>
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><h3 style={{ margin: 0 }}>Últimos lançamentos</h3><Link className="lk" href="/lancamentos">Ver todos</Link></div>
          {recent.data?.items.length ? (
            <table><tbody>
              {recent.data.items.map((t) => (
                <tr className="tr" key={t.id}>
                  <td className="dtc">{t.d.slice(8)}/{t.d.slice(5, 7)}</td>
                  <td><div className="nm">{t.s || t.c}</div><div className="sub">{t.c}</div></td>
                  <td className={`r vl ${t.t === 'R' ? 'pos' : 'neg'}`}>{t.t === 'R' ? '+' : '−'} {formatBRL(Math.abs(t.v))}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <div className="empty" style={{ padding: '24px 0' }}><p>Nenhum lançamento neste período.</p><Link className="b" href="/lancamentos?novo=D">Novo lançamento</Link></div>}
        </div>
      </div>
    </>
  )
}
