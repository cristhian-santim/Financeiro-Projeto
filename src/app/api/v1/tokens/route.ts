import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { requireSession } from '@/server/auth'
import { handle, readJson } from '@/server/route'
import { createApiToken, listTokens } from '@/server/repo/tokens'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listTokens(getDb()) }))

export const POST = (req: Request) =>
  handle(req, async (who) => {
    requireSession(who)
    const { app } = who
    const b = (await readJson(req)) as { name?: unknown } | null
    return json(createApiToken(getDb(), app, b?.name), { status: 201 })
  })
