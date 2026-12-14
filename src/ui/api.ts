/** Erro devolvido pela API (`{error:{code,message}}`) ou falha de rede (status 0). */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}
/** O que a tela diz quando uma gravação perde para outra (409 de revisão): o valor otimista volta e a tela recarrega. */
export const CONFLICT_MESSAGE = 'Alguém alterou este registro; recarregamos.'
/** 409: alguém (outro app ou outra aba) alterou o registro. A tela deve recarregar e avisar. */
export class ConflictError extends ApiError {
  constructor(message: string, code = 'conflict') {
    super(409, code, message)
    this.name = 'ConflictError'
  }
}
/** 401: sem sessão ou token revogado. A tela leva para /entrar. */
export class UnauthorizedError extends ApiError {
  constructor(message = 'Sessão inválida. Entre de novo.') {
    super(401, 'unauthorized', message)
    this.name = 'UnauthorizedError'
  }
}

export type ApiInit = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** `rev` do objeto que está sendo alterado; vira `If-Match`. */
  rev?: number
  signal?: AbortSignal
}

/** Chama `/api/v1<path>` com o cookie de sessão. Erros viram ApiError/ConflictError/UnauthorizedError. */
export async function apiFetch<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (init.rev !== undefined) headers['If-Match'] = `"${init.rev}"`
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
      credentials: 'same-origin',
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    throw new ApiError(0, 'network', 'Sem conexão com o servidor.')
  }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T
  let code = 'http', message = `O servidor respondeu ${res.status}.`
  try {
    const j = await res.json()
    if (j?.error?.message) { code = j.error.code ?? code; message = j.error.message }
  } catch { /* corpo que não é JSON: fica a mensagem genérica */ }
  if (res.status === 409) throw new ConflictError(message, code)
  if (res.status === 401) throw new UnauthorizedError(message)
  throw new ApiError(res.status, code, message)
}

/** Baixa um arquivo da API (backup, Excel): devolve o conteúdo e o nome sugerido em `content-disposition`. */
export async function apiDownload(path: string, fallbackName = 'arquivo'): Promise<{ blob: Blob; filename: string }> {
  let res: Response
  try {
    res = await fetch(`/api/v1${path}`, { credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'network', 'Sem conexão com o servidor.')
  }
  if (!res.ok) {
    let code = 'http', message = `O servidor respondeu ${res.status}.`
    try {
      const j = await res.json()
      if (j?.error?.message) { code = j.error.code ?? code; message = j.error.message }
    } catch { /* corpo que não é JSON */ }
    if (res.status === 409) throw new ConflictError(message, code)
    if (res.status === 401) throw new UnauthorizedError(message)
    throw new ApiError(res.status, code, message)
  }
  const m = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)
  return { blob: await res.blob(), filename: m?.[1] ?? fallbackName }
}
