'use client'
import { PEOPLE } from '@/ui/people'
import { useNet, usePeriodActions, usePerson } from './PeriodProvider'

/** Filtros de pessoa e "visão líquida" (o `Filtros` do app antigo): valem para todas as telas. Não depende de ano nem de mês. */
export function PersonFilter() {
  const person = usePerson()
  const net = useNet()
  const setPeriod = usePeriodActions()
  return (
    <div className="pf">
      <select aria-label="Pessoa" value={person} onChange={(e) => setPeriod({ person: e.target.value })}>
        <option value="">Todas as pessoas</option>
        {PEOPLE.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
      <label className="chk" title="Cancela os reembolsos e mostra o seu custo real">
        <input type="checkbox" checked={net} onChange={(e) => setPeriod({ net: e.target.checked })} /> Visão líquida
      </label>
    </div>
  )
}
