import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { setCardPrice } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(req, async ({ app }) => {
    const b = (await readJson(req)) as { value?: unknown; from?: unknown } | null
    const c = setCardPrice(getDb(), app, (await params).id, b?.value, b?.from)
    return json(c, { rev: c.rev })
  })
