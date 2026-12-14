import { getDb } from '@/server/db'
import { HttpError, ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteItem, getItem, updateItem, validateItem } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export const GET = (req: Request, { params }: Ctx) =>
  handle(req, async () => {
    const it = getItem(getDb(), (await params).id)
    if (!it) throw new HttpError(404, 'not_found', 'Item não encontrado.')
    return json(it, { rev: it.rev })
  })

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const it = updateItem(getDb(), app, id, validateItem(await readJson(req)), (rev) => ifMatch(req, rev))
    return json(it, { rev: it.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteItem(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
