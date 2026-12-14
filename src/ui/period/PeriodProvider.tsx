'use client'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type Period = {
  year: number
  /** 0–11, ou -1 para o ano todo. */
  month: number
  /** '' = todas as pessoas. */
  person: string
  /** Descontar o que é reembolsado por terceiros (modo "líquido"). */
  net: boolean
}
type SetPeriod = (p: Partial<Period>) => void

// Um contexto por valor: quem só lê a pessoa não renderiza de novo quando o mês muda (e assim por diante).
// Todos guardam valores simples (número, texto, booleano) ou uma função estável, comparados por `Object.is`.
const YearCtx = createContext<number | null>(null)
const MonthCtx = createContext<number | null>(null)
const PersonCtx = createContext<string | null>(null)
const NetCtx = createContext<boolean | null>(null)
const ActionsCtx = createContext<SetPeriod | null>(null)

const nowPeriod = (): Period => {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth(), person: '', net: false }
}

/** Estado de período compartilhado pelas telas (`Y`, `M`, pessoa e "líquido" do app antigo). */
export function PeriodProvider({ children, initial }: { children: ReactNode; initial?: Partial<Period> }) {
  const [p, setP] = useState<Period>(() => ({ ...nowPeriod(), ...initial }))
  // sem mudança real, o estado não muda (nenhuma releitura de contexto à toa)
  const setPeriod = useCallback<SetPeriod>(
    (n) => setP((o) => (Object.entries(n).every(([k, v]) => v === undefined || o[k as keyof Period] === v) ? o : { ...o, ...n })),
    [],
  )
  return (
    <ActionsCtx.Provider value={setPeriod}>
      <YearCtx.Provider value={p.year}>
        <MonthCtx.Provider value={p.month}>
          <PersonCtx.Provider value={p.person}>
            <NetCtx.Provider value={p.net}>{children}</NetCtx.Provider>
          </PersonCtx.Provider>
        </MonthCtx.Provider>
      </YearCtx.Provider>
    </ActionsCtx.Provider>
  )
}

function need<T>(v: T | null, name: string): T {
  if (v === null) throw new Error(`${name} fora do PeriodProvider`)
  return v
}
export const useYear = () => need(useContext(YearCtx), 'useYear')
/** 0–11, ou -1 para o ano todo. */
export const useMonth = () => need(useContext(MonthCtx), 'useMonth')
export const usePerson = () => need(useContext(PersonCtx), 'usePerson')
export const useNet = () => need(useContext(NetCtx), 'useNet')
/** Só a função de mudar o período: estável, quem a usa não renderiza quando o período muda. */
export const usePeriodActions = () => need(useContext(ActionsCtx), 'usePeriodActions')

/** Tudo de uma vez. Prefira os hooks estreitos: este renderiza a cada mudança de qualquer parte do período. */
export function usePeriod(): Period & { setPeriod: SetPeriod } {
  const year = useYear(), month = useMonth(), person = usePerson(), net = useNet(), setPeriod = usePeriodActions()
  return useMemo(() => ({ year, month, person, net, setPeriod }), [year, month, person, net, setPeriod])
}
