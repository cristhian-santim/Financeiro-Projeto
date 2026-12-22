'use client'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'
import type { Cfg } from '@/ui/theme'
import { Icon } from './Icon'

type Setting = { value: Cfg; rev: number }

/** Barra superior: menu (celular), controles de período (Task 18, via `children`), busca e modo privacidade. */
export function Topbar({ onMenu, children }: { onMenu: () => void; children?: ReactNode }) {
  const router = useRouter()
  const qc = useQueryClient()
  const cfg = useQuery({ queryKey: queryKeys.settings('cfg'), queryFn: () => apiFetch<Setting>('/settings/cfg') })
  const priv = !!cfg.data?.value.priv

  const togglePriv = async () => {
    if (!cfg.data) return
    const next = await apiFetch<Setting>('/settings/cfg', { method: 'PUT', body: { value: { ...cfg.data.value, priv: !priv } }, rev: cfg.data.rev })
    qc.setQueryData(queryKeys.settings('cfg'), next)
  }

  return (
    <div id="top">
      <button className="ib mbtn" onClick={onMenu} aria-label="Abrir menu"><Icon name="menu" /></button>
      {children}
      <label className="srch">
        <Icon name="search" />
        <input
          placeholder="Buscar por nome, categoria ou valor ( / )"
          aria-label="Buscar lançamentos"
          onKeyDown={(e) => {
            if (e.key === 'Enter') router.push(`/lancamentos?q=${encodeURIComponent((e.target as HTMLInputElement).value)}`)
          }}
        />
      </label>
      <div className="tbr">
        <button className="ib" onClick={togglePriv} disabled={!cfg.data} aria-pressed={priv} aria-label={priv ? 'Mostrar valores' : 'Ocultar valores'} title={priv ? 'Mostrar valores' : 'Ocultar valores'}>
          <Icon name={priv ? 'eyeoff' : 'eye'} />
        </button>
      </div>
    </div>
  )
}
