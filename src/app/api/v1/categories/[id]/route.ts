import { getDb } from '@/server/db'
import { HttpError, ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteCategory, updateCategory } from '@/server/repo/categories'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }
const idOf = async (p: Ctx['params']) => {
  const id = Number((await p).id)
  if (!Number.isInteger(id)) throw new HttpError(404, 'not_found', 'Categoria não encontrada.')
  return id
}

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = await idOf(params)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const c = updateCategory(getDb(), app, id, await readJson(req), (rev) => ifMatch(req, rev))
    return json(c, { rev: c.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = await idOf(params)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteCategory(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
