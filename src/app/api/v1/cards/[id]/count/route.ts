import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { countCardCharge } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(req, async ({ app }) => {
    const b = (await readJson(req)) as { ym?: unknown } | null
    const t = countCardCharge(getDb(), app, (await params).id, b?.ym, today())
    return json(t, { status: 201, rev: t.rev })
  })
