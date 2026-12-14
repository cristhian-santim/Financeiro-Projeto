'use client'
import { useCallback, useEffect, useState } from 'react'

/**
 * Exclusão em dois cliques (`cf` do app antigo): o 1º clique arma o botão daquele item; o 2º, em até `ms`, executa.
 * Passado o prazo (ou ao armar outro item) o botão volta ao normal.
 */
export function useTwoClick(ms = 3000) {
  const [armed, setArmed] = useState<string | null>(null)
  useEffect(() => {
    if (armed === null) return
    const t = setTimeout(() => setArmed(null), ms)
    return () => clearTimeout(t)
  }, [armed, ms])
  const press = useCallback(
    (id: string, run: () => void) => {
      if (armed !== id) return setArmed(id)
      setArmed(null)
      run()
    },
    [armed],
  )
  return { armed, press }
}
