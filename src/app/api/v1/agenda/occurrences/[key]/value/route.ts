import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { setOccurrenceValue } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const PUT = (req: Request, { params }: { params: Promise<{ key: string }> }) =>
  handle(req, async ({ app }) => {
    const key = decodeURIComponent((await params).key)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const body = (await readJson(req)) as { value?: unknown } | null
    const r = setOccurrenceValue(getDb(), app, key, body?.value, (rev) => ifMatch(req, rev))
    return json(r, { rev: r.rev })
  })
