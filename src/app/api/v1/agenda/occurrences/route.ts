import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { listOccurrences } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) =>
  handle(req, () => {
    const u = new URL(req.url).searchParams
    return json({ items: listOccurrences(getDb(), today(), u.get('from') ?? undefined, u.get('to') ?? undefined) })
  })
