'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

type ToastFn = (message: string, undo?: () => void) => void
const Ctx = createContext<{ toast: ToastFn }>({ toast: () => {} })

/** `useToast().toast(mensagem, desfazer?)`: aviso de 3,4 s, ou 8 s com botão Desfazer (como no app antigo). Fora do provider não faz nada. */
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ message: string; undo?: () => void } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toast = useCallback<ToastFn>((message, undo) => {
    clearTimeout(timer.current)
    setT({ message, undo })
    timer.current = setTimeout(() => setT(null), undo ? 8000 : 3400)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const value = useMemo(() => ({ toast }), [toast])
  return (
    <Ctx.Provider value={value}>
      {children}
      {t && (
        <div id="toast" role="status" aria-live="polite" style={{ display: 'flex' }}>
          {t.message}
          {t.undo && (
            <button className="tbtn" onClick={() => { clearTimeout(timer.current); t.undo?.(); setT(null) }}>Desfazer</button>
          )}
        </div>
      )}
    </Ctx.Provider>
  )
}
