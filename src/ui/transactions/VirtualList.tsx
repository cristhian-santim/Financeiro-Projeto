'use client'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

type Props<T> = {
  items: T[]
  heightOf: (item: T) => number
  renderItem: (item: T, index: number) => ReactNode
  /** Altura máxima da janela de rolagem (CSS). */
  maxHeight?: string
  /** Altura usada quando o navegador ainda não mediu a janela (primeira pintura, testes). */
  fallbackViewport?: number
  overscan?: number
  testId?: string
  label?: string
}

/** Lista com janela: só as linhas visíveis (+ margem) vão para o DOM, mesmo com milhares de itens. Alturas por item são fixas. */
export function VirtualList<T>({ items, heightOf, renderItem, maxHeight = 'min(72vh, 760px)', fallbackViewport = 640, overscan = 8, testId, label }: Props<T>) {
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [viewport, setViewport] = useState(0)

  const { offsets, total } = useMemo(() => {
    const o = new Array<number>(items.length + 1)
    o[0] = 0
    for (let i = 0; i < items.length; i++) o[i + 1] = o[i] + heightOf(items[i])
    return { offsets: o, total: o[items.length] }
  }, [items, heightOf])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setViewport(el.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const vh = viewport || fallbackViewport
  const y = Math.max(0, Math.min(top, total - vh))
  // primeiro item cujo fim passa de `y` (busca binária)
  let lo = 0, hi = items.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (offsets[m + 1] <= y) lo = m + 1; else hi = m }
  const first = Math.max(0, lo - overscan)
  let last = lo
  while (last < items.length && offsets[last] < y + vh) last++
  last = Math.min(items.length, last + overscan)

  return (
    <div
      ref={box}
      data-testid={testId}
      role="table"
      aria-label={label}
      aria-rowcount={items.length}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      style={{ overflowY: 'auto', height: total, maxHeight, position: 'relative' }}
    >
      <div style={{ height: total, position: 'relative' }}>
        {items.slice(first, last).map((it, k) => {
          const i = first + k
          return (
            <div key={i} style={{ position: 'absolute', top: offsets[i], left: 0, right: 0, height: offsets[i + 1] - offsets[i] }}>
              {renderItem(it, i)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
