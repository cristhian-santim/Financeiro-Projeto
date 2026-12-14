'use client'
import { useEffect, useRef } from 'react'
import type { ChartConfiguration } from 'chart.js'

type Props = { config: ChartConfiguration; height?: number; label: string }

/**
 * Um gráfico Chart.js. Carrega a biblioteca sob demanda e DESTRÓI a instância ao desmontar ou quando `config` muda
 * (por isso o chamador deve memoizar `config`): sem isso cada troca de período deixaria um canvas vivo na memória.
 */
export function ChartCanvas({ config, height = 280, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let chart: { destroy: () => void } | undefined
    let cancelled = false
    void import('chart.js/auto').then(({ default: Chart }) => {
      if (cancelled || !canvas.current) return
      const base = { responsive: true, maintainAspectRatio: false, animation: false as const }
      chart = new Chart(canvas.current, { ...config, options: { ...base, ...(config.options ?? {}) } })
    })
    return () => {
      cancelled = true
      chart?.destroy()
    }
  }, [config])
  return (
    <div className="cb" style={{ height }}>
      <canvas ref={canvas} role="img" aria-label={label} />
    </div>
  )
}
