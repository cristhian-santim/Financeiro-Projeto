import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createReceivable, listReceivables, validateReceivable } from '@/server/repo/receivables'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json(listReceivables(getDb(), new URL(req.url).searchParams.get('ym') ?? undefined)))

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const r = createReceivable(getDb(), app, validateReceivable(await readJson(req), true))
    return json(r, { status: 201, rev: r.rev })
  })
