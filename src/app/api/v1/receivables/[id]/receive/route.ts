import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { receiveReceivable } from '@/server/repo/receivables'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(req, async ({ app }) => {
    const t = receiveReceivable(getDb(), app, (await params).id, await readJson(req), today())
    return json(t, { status: 201, rev: t.rev })
  })
