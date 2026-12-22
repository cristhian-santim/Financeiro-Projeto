'use client'
import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { expectedForPeriod } from '@/domain/budget'
import { formatBRL, parseMoney } from '@/domain/money'
import { ApiError, apiFetch } from '@/ui/api'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { Doughnut } from '@/ui/charts/Doughnut'
import { centsToInput } from '@/ui/format'
import { useMonth, usePerson, useYear } from '@/ui/period/PeriodProvider'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { NO_FILTERS, useCategories, useTransactions } from '@/ui/transactions/hooks'
import { Kpi } from './Kpi'
import { pct, useBudgets, useColors, useSummary } from './hooks'

/** Resumo do mês (`pMes`): real × esperado por categoria (esperado editável) e gastos por dia. */
export function MonthScreen() {
  const year = useYear()
  const month = useMonth()
  const person = usePerson()
  const router = useRouter()
  const go = (cat: string) => router.push(`/lancamentos?cat=${encodeURIComponent(cat)}&t=D`)
  const { data: s } = useSummary()
  const budgets = useBudgets().data
  const cats = useCategories().data ?? []
  const colors = useColors()
  const { items } = useTransactions(year, month, person, NO_FILTERS)
  const { toast } = useToast()
  const qc = useQueryClient()
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`

  const save = useMutation({
    mutationFn: async ({ category, text }: { category: string; text: string }) => {
      const row = budgets?.rows.find((r) => r.ym === ym && r.category === category)
      const v = parseMoney(text)
      const path = `/budgets/${ym}/${encodeURIComponent(category)}`
      if (v === null || v < 0) { if (row) await apiFetch(path, { method: 'DELETE', rev: row.rev }); return }
      await apiFetch(path, { method: 'PUT', body: { value: v }, rev: row?.rev ?? 0 })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.all.budgets }),
    onError: (e) => { toast(e instanceof ApiError ? e.message : 'Não foi possível salvar.'); void qc.invalidateQueries({ queryKey: queryKeys.all.budgets }) },
  })

  const perDay = useMemo(() => {
    if (month < 0) return null
    const n = new Date(year, month + 1, 0).getDate()
    const v = Array(n).fill(0)
    for (const t of items) if (t.t === 'D' && t.ps !== 'cancel' && !t.h) v[+t.d.slice(8) - 1] += t.v / 100
    return { type: 'bar' as const, data: { labels: v.map((_, i) => i + 1), datasets: [{ label: 'Despesas', data: v, backgroundColor: '#d9583a' }] }, options: { plugins: { legend: { display: false } } } }
  }, [items, year, month])

  if (!s || !budgets) return <div className="card"><p className="mut">Carregando…</p></div>
  const { R, D } = s.totals
  const spent = new Map(s.byCategory.D)
  const rows = cats.filter((c) => c.t === 'D').map((c) => ({ c, real: spent.get(c.n) ?? 0, exp: expectedForPeriod(budgets.bud, year, month, c.n) })).filter((r) => r.real || r.exp)
  const tE = rows.reduce((a, r) => a + r.exp, 0)
  const sr = R - D, se = R - tE

  return (
    <>
      <div className="kpis">
        <Kpi id="saldo" main label="Saldo real" value={formatBRL(sr)} tone={sr < 0 ? 'neg' : 'pos'}>
          <span className="mut" style={{ fontSize: 12 }}>esperado {formatBRL(se)} · diferença <b className={sr - se < 0 ? 'neg' : 'pos'}>{formatBRL(sr - se)}</b></span>
        </Kpi>
        <Kpi id="receitas" label="Receitas" value={formatBRL(R)} />
        <Kpi id="despesas" label="Despesas" value={formatBRL(D)}><span className="mut" style={{ fontSize: 12 }}>gastos esperados {formatBRL(tE)}</span></Kpi>
      </div>
      <div className="g2">
        <div className="card">
          <h3>Despesas: real × esperado</h3>
          {rows.length ? (
            <div className="tw"><table>
              <thead><tr><th>Categoria</th><th className="r">Real</th><th className="r">Esperado</th><th className="r">Diferença</th></tr></thead>
              <tbody>
                {rows.map(({ c, real, exp }) => (
                  <tr key={c.n} className="tr" role="link" tabIndex={0} title={`Ver os lançamentos de ${c.n}`} aria-label={`Ver lançamentos de ${c.n}`} onClick={() => go(c.n)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) go(c.n) }}>
                    <td><span style={{ color: c.c }}>●</span> {c.n} <span className="mut">{pct(real, D)}%</span>
                      {exp ? <div className="bar"><i className={real > exp ? 'o' : ''} style={{ width: `${Math.min(100, (real / exp) * 100)}%` }} /></div> : null}
                    </td>
                    <td className="r">{formatBRL(real)}</td>
                    <td className="r" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      {month < 0 ? <span className="mut">{exp ? formatBRL(exp) : '—'}</span> : (
                        <input key={`${ym}-${c.n}-${exp}`} style={{ width: 96, textAlign: 'right' }} defaultValue={exp ? centsToInput(exp) : ''} placeholder="0,00" aria-label={`Esperado ${c.n}`}
                          onBlur={(e) => { if (e.target.value !== (exp ? centsToInput(exp) : '')) save.mutate({ category: c.n, text: e.target.value }) }} />
                      )}
                    </td>
                    <td className={`r ${exp && real > exp ? 'neg' : ''}`}>{exp ? formatBRL(exp - real) : '—'}</td>
                  </tr>
                ))}
                <tr><th>Total</th><th className="r">{formatBRL(D)}</th><th className="r">{formatBRL(tE)}</th><th className="r">{formatBRL(tE - D)}</th></tr>
              </tbody>
            </table></div>
          ) : <p className="mut">Sem despesas neste período.</p>}
          <p className="mut sm" style={{ marginTop: 8 }}>{month < 0 ? 'Escolha um mês para editar o esperado.' : 'O esperado vale para este mês e os seguintes até você mudar de novo.'}</p>
        </div>
        <div className="card">
          <h3>{month < 0 ? 'Despesas por categoria' : 'Gastos por dia'}</h3>
          {perDay ? <ChartCanvas config={perDay} label="Gastos por dia" /> : <Doughnut data={s.byCategory.D} colors={colors} label="Despesas por categoria" height={280} />}
        </div>
      </div>
    </>
  )
}
