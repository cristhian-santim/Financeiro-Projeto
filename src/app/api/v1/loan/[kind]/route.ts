import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { addMovement, kindOf, validateMovement } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ kind: string }> }) =>
  handle(req, async ({ app }) => {
    const kind = kindOf((await params).kind)
    const m = addMovement(getDb(), app, kind, validateMovement(kind, await readJson(req), true))
    return json(m, { status: 201, rev: m.rev })
  })
