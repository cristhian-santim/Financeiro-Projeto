import type { ReactNode } from 'react'

/** Cartão de indicador (`kpi` do app antigo). */
export function Kpi({ id, label, value, tone, main, children }: { id: string; label: string; value: ReactNode; tone?: 'pos' | 'neg' | ''; main?: boolean; children?: ReactNode }) {
  return (
    <div className={`kpi ${main ? 'main' : ''}`} data-testid={`kpi-${id}`}>
      <div className="lb">{label}</div>
      <div className={`v ${tone ?? ''}`}>{value}</div>
      {children}
    </div>
  )
}

/** Variação contra o mês anterior (`dl`): para despesas, subir é ruim (`inverse`). */
export function Delta({ pct, inverse }: { pct: number | null; inverse?: boolean }) {
  if (pct == null || pct === 0) return null
  const bad = inverse ? pct > 0 : pct < 0
  return <span className={`dl ${bad ? 'bad' : 'good'}`}>{pct > 0 ? '↑' : '↓'} {Math.abs(pct)}% vs mês anterior</span>
}
