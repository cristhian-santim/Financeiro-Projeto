export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

/** Resposta JSON; com `rev`, devolve o ETag `"<rev>"` para o cliente usar em `If-Match`. */
export function json(data: unknown, init: ResponseInit & { rev?: number } = {}): Response {
  const { rev, ...rest } = init
  const headers = new Headers(rest.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  if (rev != null) headers.set('etag', `"${rev}"`)
  return new Response(JSON.stringify(data), { ...rest, headers })
}

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message } }, { status: e.status })
  console.error(e)
  return json({ error: { code: 'internal', message: 'Erro interno.' } }, { status: 500 })
}

/** Exige `If-Match` com a revisão atual: 428 sem o cabeçalho, 409 se outro cliente alterou antes. */
export function ifMatch(req: Request, current: number): void {
  const h = req.headers.get('if-match')
  if (h == null) throw new HttpError(428, 'precondition_required', 'Envie o cabeçalho If-Match com a revisão (ETag) do registro.')
  if (h.replace(/^W\//, '').replace(/"/g, '').trim() !== String(current)) {
    throw new HttpError(409, 'conflict', 'O registro foi alterado por outro cliente. Recarregue e tente de novo.')
  }
}
