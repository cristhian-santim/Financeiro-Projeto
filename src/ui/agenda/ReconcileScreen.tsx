'use client'
import { useQueries, useQuery } from '@tanstack/react-query'
import { formatBRL } from '@/domain/money'
import { apiFetch } from '@/ui/api'
import { MONTHS } from '@/ui/format'
import { queryKeys } from '@/ui/queryKeys'
import type { Summary } from '@/ui/dashboards/hooks'

const toCents = (reais: number) => Math.round(reais * 100)
const Diff = ({ v }: { v: number }) => (Math.abs(v) < 1 ? <span className="pos">0,00</span> : <b className="neg">{formatBRL(v)}</b>)

/** Conciliação (`pConc`): totais do app contra a planilha de referência, mês a mês. A referência é guardada em reais (como veio do backup). */
export function ReconcileScreen() {
  const ref = useQuery({ queryKey: queryKeys.settings('ref'), queryFn: () => apiFetch<{ value: Record<string, [number, number]>; rev: number }>('/settings/ref') })
  const months = Object.keys(ref.data?.value ?? {}).sort()
  const years = [...new Set(months.map((m) => m.slice(0, 4)))]
  const sums = useQueries({ queries: years.map((y) => ({ queryKey: queryKeys.summary({ year: +y }), queryFn: () => apiFetch<Summary>(`/summary?year=${y}`) })) })
  const byYear = new Map(years.map((y, i) => [y, sums[i].data]))

  if (ref.isPending) return <div className="card"><p className="mut">Carregando…</p></div>
  if (ref.error) return <div className="card empty"><h3>Não consegui carregar a referência</h3><p>{(ref.error as Error).message}</p></div>
  if (!months.length) return <div className="card empty"><h3>Totais do app × planilha</h3><p>Não há planilha de referência neste banco. Ela vem junto do backup importado e serve só para conferir a migração.</p></div>

  return (
    <div className="card">
      <h3>Totais do app × planilha</h3>
      <p className="mut sm">Valores de referência vindos da sua tabela de validação. Meses sem referência não aparecem aqui.</p>
      <div className="tw"><table>
        <thead><tr><th>Mês</th><th className="r">Receita app</th><th className="r">Planilha</th><th className="r">Dif.</th><th className="r">Despesa app</th><th className="r">Planilha</th><th className="r">Dif.</th></tr></thead>
        <tbody>
          {months.map((k) => {
            const s = byYear.get(k.slice(0, 4))
            const m = +k.slice(5, 7) - 1
            const [pr, pd] = ref.data!.value[k].map(toCents)
            const r = s?.monthly.R[m], d = s?.monthly.D[m]
            return (
              <tr key={k} data-testid={`rec-${k}`}>
                <td>{MONTHS[m].slice(0, 3)}/{k.slice(2, 4)}</td>
                <td className="r">{r === undefined ? '…' : formatBRL(r)}</td><td className="r mut">{formatBRL(pr)}</td><td className="r">{r === undefined ? '' : <Diff v={r - pr} />}</td>
                <td className="r">{d === undefined ? '…' : formatBRL(d)}</td><td className="r mut">{formatBRL(pd)}</td><td className="r">{d === undefined ? '' : <Diff v={d - pd} />}</td>
              </tr>
            )
          })}
        </tbody>
      </table></div>
    </div>
  )
}
