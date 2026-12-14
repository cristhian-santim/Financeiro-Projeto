'use client'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { ApiError, UnauthorizedError, apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'
import { applyConfig, type Cfg } from '@/ui/theme'
import { ToastProvider } from '@/ui/shell/Toast'
import { PeriodProvider } from '@/ui/period/PeriodProvider'

function toLogin(e: unknown) {
  if (e instanceof UnauthorizedError && !location.pathname.startsWith('/entrar')) location.href = '/entrar'
}

function makeClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: toLogin }),
    mutationCache: new MutationCache({ onError: toLogin }),
    defaultOptions: {
      queries: {
        // dado "velho" por 15 s; ao voltar para a aba ou reconectar, rebusca (outros apps também gravam)
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
      },
    },
  })
}

/** Aplica tema, cores, densidade e privacidade da configuração salva e acompanha o tema do sistema. */
function ConfigApplier() {
  const pathname = usePathname()
  const { data } = useQuery({
    queryKey: queryKeys.settings('cfg'),
    queryFn: () => apiFetch<{ value: Cfg; rev: number }>('/settings/cfg'),
    enabled: !pathname.startsWith('/entrar'),
  })
  const cfg = data?.value
  useEffect(() => {
    if (!cfg) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => applyConfig(cfg, document.documentElement, document.body, mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [cfg])
  return null
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient)
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ConfigApplier />
        <PeriodProvider>{children}</PeriodProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
