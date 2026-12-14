'use client'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatBRL, parseMoney } from '@/domain/money'
import { ApiError, apiFetch } from '@/ui/api'
import { Doughnut } from '@/ui/charts/Doughnut'
import { ChartCanvas } from '@/ui/charts/ChartCanvas'
import { centsToInput, MONTHS } from '@/ui/format'
import { usePeriod } from '@/ui/period/PeriodProvider'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { Kpi } from './Kpi'
import { useColors, useSummary } from './hooks'

type Setting = { key: string; value: Record<string, number>; rev: number }

/** Gráficos do ano (`pPainel`): saldo do ano ou acumulado, receitas, despesas, sobra, mês a mês e roscas por categoria. */
export function PanelScreen() {
  const { year } = usePeriod()
  const { data: s } = useSummary({ month: -1 })
  const colors = useColors()
  const [acc, setAcc] = useState(false)
  const { toast } = useToast()
  const qc = useQueryClient()
  const openSetting = useQuery({ queryKey: queryKeys.settings('open'), queryFn: () => apiFetch<Setting>('/settings/open') })
  const saveOpen = useMutation({
    mutationFn: (value: Record<string, number>) => apiFetch<Setting>('/settings/open', { method: 'PUT', body: { value }, rev: openSetting.data?.rev ?? 0 }),
    onSuccess: (d) => { qc.setQueryData(queryKeys.settings('open'), d); void qc.invalidateQueries({ queryKey: queryKeys.all.summary }) },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Não foi possível salvar.'),
  })

  const barConfig = useMemo(() => {
    if (!s) return null
    const r = s.monthly.R, d = s.monthly.D
    const b0 = acc ? s.opening.value : 0
    let run = b0
    return {
      type: 'bar' as const,
      data: {
        labels: MONTHS.map((n) => n.slice(0, 3)),
        datasets: [
          { label: 'Receitas', data: r.map((v) => v / 100), backgroundColor: '#0e8a62' },
          { label: 'Despesas', data: d.map((v) => v / 100), backgroundColor: '#d9583a' },
          { type: 'line' as const, label: 'Saldo do mês', data: r.map((v, i) => (v - d[i]) / 100), borderColor: '#2f6fb5', backgroundColor: '#2f6fb5', tension: 0.3 },
          { type: 'line' as const, label: 'Saldo acumulado', data: r.map((v, i) => ((run += v - d[i]), run / 100)), borderColor: '#7a4fb0', backgroundColor: '#7a4fb0', borderDash: [5, 4], tension: 0.3 },
        ],
      },
    }
  }, [s, acc])

  if (!s) return <div className="card"><p className="mut">Carregando…</p></div>
  const { R, D } = s.totals
  const empty = R === 0 && D === 0 && s.byCategory.D.length === 0 && s.byCategory.R.length === 0
  if (empty) return <div className="card empty"><h2>Nenhum lançamento em {year}</h2><p className="mut">Registre o primeiro na tela de Lançamentos.</p></div>
  const saldo = acc ? s.balances.previsto : R - D
  const atual = acc ? s.balances.atual : s.balances.atual - s.opening.value
  const diff = s.opening.value - s.opening.calculated

  return (
    <>
      <div className="row" style={{ marginBottom: 14, alignItems: 'center' }}>
        <div className="seg">
          <button className={acc ? '' : 'on'} onClick={() => setAcc(false)}>Saldo do ano</button>
          <button className={acc ? 'on' : ''} onClick={() => setAcc(true)}>Saldo acumulado</button>
        </div>
      </div>
      <div className="kpis">
        <Kpi id="saldo" main label={`${acc ? 'Saldo acumulado até' : 'Saldo de'} ${year}`} value={formatBRL(saldo)} tone={saldo < 0 ? 'neg' : 'pos'}>
          <span className="mut" style={{ fontSize: 12 }}>atual (só o pago e recebido): {formatBRL(atual)}</span>
        </Kpi>
        <Kpi id="receitas" label="Receitas" value={formatBRL(R)} />
        <Kpi id="despesas" label="Despesas" value={formatBRL(D)} />
        <Kpi id="sobra" label="Sobra da renda" value={`${R ? Math.round(((R - D) / R) * 100) : 0}%`} />
      </div>
      {acc && (
        <div className="card"><div className="row">
          <label style={{ flex: '0 1 220px' }}>Saldo de abertura de {year}
            <input key={s.opening.value} defaultValue={centsToInput(s.opening.value)} aria-label={`Saldo de abertura de ${year}`}
              onBlur={(e) => {
                const v = parseMoney(e.target.value)
                if (e.target.value.trim() === '') { const { [String(year)]: _x, ...rest } = openSetting.data?.value ?? {}; return saveOpen.mutate(rest) }
                if (v === null) return toast('Valor inválido.')
                if (v !== s.opening.value) saveOpen.mutate({ ...(openSetting.data?.value ?? {}), [String(year)]: v })
              }} />
          </label>
          <p className="mut sm" style={{ flex: '1 1 260px', margin: 0 }}>
            Calculado dos dados de {year - 1}: <b>{formatBRL(s.opening.calculated)}</b>.
            {s.opening.manual && diff !== 0 && <> <b className="neg">Diferença de {formatBRL(diff)} em relação ao valor informado.</b> <button className="lk" onClick={() => { const { [String(year)]: _x, ...rest } = openSetting.data?.value ?? {}; saveOpen.mutate(rest) }}>Usar o calculado</button></>}
          </p>
        </div></div>
      )}
      <div className="card"><h3>Mês a mês</h3>{barConfig && <ChartCanvas config={barConfig} label={`Receitas, despesas e saldo por mês em ${year}`} />}</div>
      <div className="g2">
        <div className="card"><h3>Despesas por categoria</h3><Doughnut data={s.byCategory.D} colors={colors} label="Despesas por categoria" height={280} /></div>
        <div className="card"><h3>Receitas por categoria</h3><Doughnut data={s.byCategory.R} colors={colors} label="Receitas por categoria" height={280} /></div>
      </div>
    </>
  )
}
