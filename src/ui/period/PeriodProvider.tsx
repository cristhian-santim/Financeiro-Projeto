'use client'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

export type Period = {
  year: number
  /** 0–11, ou -1 para o ano todo. */
  month: number
  /** '' = todas as pessoas. */
  person: string
  /** Descontar o que é reembolsado por terceiros (modo "líquido"). */
  net: boolean
}
type Ctx = Period & { setPeriod: (p: Partial<Period>) => void }

const PeriodCtx = createContext<Ctx | null>(null)

const nowPeriod = (): Period => {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth(), person: '', net: false }
}

/** Estado de período compartilhado pelas telas (`Y`, `M`, pessoa e "líquido" do app antigo). */
export function PeriodProvider({ children, initial }: { children: ReactNode; initial?: Partial<Period> }) {
  const [p, setP] = useState<Period>(() => ({ ...nowPeriod(), ...initial }))
  const value = useMemo<Ctx>(() => ({ ...p, setPeriod: (n) => setP((o) => ({ ...o, ...n })) }), [p])
  return <PeriodCtx.Provider value={value}>{children}</PeriodCtx.Provider>
}

export function usePeriod(): Ctx {
  const c = useContext(PeriodCtx)
  if (!c) throw new Error('usePeriod fora do PeriodProvider')
  return c
}
