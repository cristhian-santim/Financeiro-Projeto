'use client'
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useMonth, usePeriodActions, useYear } from '@/ui/period/PeriodProvider'

/** Atalhos do app antigo: N novo lançamento, / busca, [ e ] período anterior/próximo, ? ajuda. Ignora campos de texto e Ctrl/Cmd/Alt. */
export function GlobalShortcuts() {
  const router = useRouter()
  const year = useYear()
  const month = useMonth()
  const setPeriod = usePeriodActions()
  const cur = useRef({ year, month })
  cur.current = { year, month }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || t?.isContentEditable) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); router.push('/lancamentos?novo=D') }
      else if (e.key === '/') { e.preventDefault(); document.querySelector<HTMLInputElement>('input[aria-label="Buscar lançamentos"]')?.focus() }
      else if (e.key === '?') router.push('/ajuda')
      else if (e.key === '[' || e.key === ']') {
        const d = e.key === ']' ? 1 : -1
        const { year: y, month: m } = cur.current
        if (m < 0) return setPeriod({ year: y + d })
        const n = m + d
        setPeriod(n < 0 ? { year: y - 1, month: 11 } : n > 11 ? { year: y + 1, month: 0 } : { month: n })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [router, setPeriod])
  return null
}
