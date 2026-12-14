'use client'
import { useMemo } from 'react'
import { formatBRL } from '@/domain/money'
import { StackedBar } from '@/ui/charts/StackedBar'
import { MONTHS } from '@/ui/format'
import { usePeriod } from '@/ui/period/PeriodProvider'
import { pct, useColors, useSummary } from './hooks'

const z = (v: number) => (v ? formatBRL(v).replace('R$', '').trim() : '–')

function Block({ type, title, matrix, colors }: { type: 'R' | 'D'; title: string; matrix: Record<string, number[]>; colors: Map<string, string> }) {
  const names = Object.keys(matrix)
  const tot = useMemo(() => Array.from({ length: 12 }, (_, m) => names.reduce((s, n) => s + matrix[n][m], 0)), [matrix, names])
  const series = useMemo(() => names.map((n) => ({ name: n, values: matrix[n], color: colors.get(n) ?? '#8a948e' })), [names, matrix, colors])
  const gt = tot.reduce((a, b) => a + b, 0)
  return (
    <div className="card">
      <h3>{title} por categoria, mês a mês</h3>
      <StackedBar series={series} label={`${title} por categoria, mês a mês`} />
      <div className="tw" style={{ marginTop: 12 }}>
        <table data-testid={`an-${type}`}>
          <thead><tr><th>Categoria</th>{MONTHS.map((m) => <th key={m} className="r">{m.slice(0, 3)}</th>)}<th className="r">Total</th><th className="r">%</th></tr></thead>
          <tbody>
            {names.map((n) => {
              const t = matrix[n].reduce((a, b) => a + b, 0)
              return (
                <tr key={n}>
                  <td><span style={{ color: colors.get(n) }}>●</span> {n}</td>
                  {matrix[n].map((v, i) => <td key={i} className="r">{z(v)}</td>)}
                  <td className="r"><b>{formatBRL(t)}</b></td><td className="r mut">{pct(t, gt)}%</td>
                </tr>
              )
            })}
            <tr><th>Total</th>{tot.map((v, i) => <th key={i} className="r">{z(v)}</th>)}<th className="r">{formatBRL(gt)}</th><th className="r">100%</th></tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Análise (`pAn`): receitas e despesas por categoria, mês a mês. */
export function AnalysisScreen() {
  const { year } = usePeriod()
  const { data: s } = useSummary({ month: -1 })
  const colors = useColors()
  if (!s) return <div className="card"><p className="mut">Carregando…</p></div>
  if (!Object.keys(s.matrix.D).length && !Object.keys(s.matrix.R).length) return <div className="card empty"><h2>Sem dados em {year}</h2><p className="mut">As análises aparecem assim que houver lançamentos.</p></div>
  return (
    <>
      <Block type="R" title="Receitas" matrix={s.matrix.R} colors={colors} />
      <Block type="D" title="Despesas" matrix={s.matrix.D} colors={colors} />
    </>
  )
}
