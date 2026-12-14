import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteReceivable, updateReceivable, validateReceivable } from '@/server/repo/receivables'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const r = updateReceivable(getDb(), app, id, validateReceivable(await readJson(req), false), (rev) => ifMatch(req, rev))
    return json(r, { rev: r.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteReceivable(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
