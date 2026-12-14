import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { setCardInstallments } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(req, async ({ app }) => {
    const b = (await readJson(req)) as { n?: unknown } | null
    return json(setCardInstallments(getDb(), app, (await params).id, b?.n, today()))
  })
