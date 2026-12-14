import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError, UnauthorizedError } from '@/ui/api'

function toLogin(e: unknown) {
  if (e instanceof UnauthorizedError && !location.pathname.startsWith('/entrar')) location.href = '/entrar'
}

/** O cliente de cache da interface: dado do servidor vive só aqui; velho em 15 s, e rebusca ao voltar para a aba ou reconectar. */
export function makeClient() {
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
