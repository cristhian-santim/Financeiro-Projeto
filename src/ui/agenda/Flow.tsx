'use client'
import { useMemo, useState } from 'react'
import { cashFlow } from '@/domain/cashflow'
import { formatBRL } from '@/domain/money'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { MONTHS } from '@/ui/format'
import { useSummary } from '@/ui/dashboards/hooks'
import { NO_FILTERS, useTransactions } from '@/ui/transactions/hooks'
import type { Occ } from './hooks'

type Props = { year: number; month: number; occs: Occ[]; accDefault: boolean; onStep: (d: -1 | 1) => void }

/** Fluxo de caixa do mês (`agFlow`): saldo previsto dia a dia, com aviso de saldo negativo. */
export function Flow({ year, month, occs, accDefault, onStep }: Props) {
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`
  const [acc, setAcc] = useState(accDefault)
  const { items: txs } = useTransactions(year, -1, '', NO_FILTERS)
  const { data: s } = useSummary({ month: -1 })
  const opening = acc ? (s?.opening.value ?? 0) : 0
  const flow = useMemo(() => cashFlow({ ym, opening, txs, occs }), [ym, opening, txs, occs])
  const config = useMemo(
    () => ({
      type: 'line' as const,
      data: {
        labels: flow.series.map((_, i) => i + 1),
        datasets: [{
          label: 'Saldo previsto', data: flow.series.map((v) => v / 100), borderColor: '#2f6fb5', backgroundColor: '#2f6fb5', tension: 0.15,
          segment: { borderColor: (c: { p1: { parsed: { y: number } } }) => (c.p1.parsed.y < 0 ? '#c2432b' : undefined) },
        }],
      },
      options: { plugins: { legend: { display: false } } },
    }),
    [flow],
  )
  return (
    <>
      <div className="card">
        <div className="row">
          <button className="ib" onClick={() => onStep(-1)} aria-label="Mês anterior">‹</button>
          <b style={{ fontSize: 18 }}>Fluxo de caixa de {MONTHS[month]} {year}</b>
          <button className="ib" onClick={() => onStep(1)} aria-label="Próximo mês">›</button>
          <label style={{ flex: '0 1 220px' }}>Saldo inicial
            <select value={acc ? '1' : '0'} onChange={(e) => setAcc(e.target.value === '1')}><option value="0">Do ano</option><option value="1">Acumulado</option></select>
          </label>
        </div>
        <p className="mut sm" style={{ margin: '10px 0 0' }}>
          Saldo atual no início do mês (só o que foi pago e recebido): <b data-testid="flow-start">{formatBRL(flow.start)}</b>; o que ficou pendente de antes entra no dia 1.
          Entram os lançamentos do mês por data e os vencimentos pendentes pela data efetiva (os que já têm lançamento não contam duas vezes).
        </p>
        {flow.firstNegativeDay && <p className="neg" style={{ margin: '8px 0 0' }}><b>Atenção:</b> o saldo previsto fica negativo a partir do dia {flow.firstNegativeDay}.</p>}
      </div>
      <div className="card"><ChartCanvas config={config} label={`Saldo previsto de ${MONTHS[month]} ${year}, dia a dia`} /></div>
    </>
  )
}
