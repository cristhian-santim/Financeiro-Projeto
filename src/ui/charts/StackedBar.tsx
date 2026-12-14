'use client'
import { useMemo } from 'react'
import { ChartCanvas } from './ChartCanvas'
import { MONTHS } from '@/ui/format'

type Props = { series: { name: string; values: number[]; color: string }[]; label: string; height?: number }

/** Barras empilhadas por mês (12 meses), uma série por categoria. Valores em centavos. */
export function StackedBar({ series, label, height = 300 }: Props) {
  const config = useMemo(
    () => ({
      type: 'bar' as const,
      data: { labels: MONTHS.map((m) => m.slice(0, 3)), datasets: series.map((s) => ({ label: s.name, data: s.values.map((v) => v / 100), backgroundColor: s.color })) },
      options: { scales: { x: { stacked: true }, y: { stacked: true } } },
    }),
    [series],
  )
  return <ChartCanvas config={config} height={height} label={label} />
}
