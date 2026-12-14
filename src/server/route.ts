import { requireAuth } from './auth'
import { errorResponse } from './http'

/** Autentica, roda o handler e converte erros em respostas JSON `{error:{code,message}}`. */
export async function handle(req: Request, fn: (who: { app: string }) => Response | Promise<Response>): Promise<Response> {
  try {
    return await fn(requireAuth(req))
  } catch (e) {
    return errorResponse(e)
  }
}

export const readJson = (req: Request) => req.json().catch(() => null)
