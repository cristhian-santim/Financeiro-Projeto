import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { today } from '@/server/clock'
import { deleteCard, updateCard } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const c = updateCard(getDb(), app, id, await readJson(req), (rev) => ifMatch(req, rev), today())
    return json(c, { rev: c.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteCard(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
