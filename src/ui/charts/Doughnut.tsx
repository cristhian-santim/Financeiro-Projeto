'use client'
import { useMemo } from 'react'
import { formatBRL } from '@/domain/money'
import { ChartCanvas } from './ChartCanvas'

type Props = { data: [string, number][]; colors: Map<string, string>; label: string; height?: number }

/** Rosca por categoria. */
export function Doughnut({ data, colors, label, height = 230 }: Props) {
  const config = useMemo(
    () => ({
      type: 'doughnut' as const,
      data: { labels: data.map((d) => d[0]), datasets: [{ data: data.map((d) => d[1] / 100), backgroundColor: data.map((d) => colors.get(d[0]) ?? '#8a948e'), borderWidth: 0 }] },
      options: { cutout: '62%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c: { label: string; parsed: number }) => ` ${c.label}: ${formatBRL(Math.round(c.parsed * 100))}` } } } },
    }),
    [data, colors],
  )
  return <ChartCanvas config={config} height={height} label={label} />
}
