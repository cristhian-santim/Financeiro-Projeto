import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteMovement, kindOf, updateMovement, validateMovement } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ kind: string; id: string }> }

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const { kind: k, id } = await params
    const kind = kindOf(k)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const m = updateMovement(getDb(), app, kind, id, validateMovement(kind, await readJson(req), false), (rev) => ifMatch(req, rev))
    return json(m, { rev: m.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const { kind: k, id } = await params
    const kind = kindOf(k)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteMovement(getDb(), app, kind, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
