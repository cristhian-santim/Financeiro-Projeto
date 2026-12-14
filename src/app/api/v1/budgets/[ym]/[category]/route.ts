import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteBudget, setBudget } from '@/server/repo/budgets'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ ym: string; category: string }> }

export const PUT = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const { ym, category } = await params
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const body = (await readJson(req)) as { value?: unknown } | null
    const b = setBudget(getDb(), app, ym, decodeURIComponent(category), body?.value, (rev) => ifMatch(req, rev))
    return json(b, { rev: b.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const { ym, category } = await params
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteBudget(getDb(), app, ym, decodeURIComponent(category), (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
