import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { summary } from '@/server/repo/summary'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) =>
  handle(req, () => {
    const u = new URL(req.url).searchParams
    return json(summary(getDb(), {
      year: u.has('year') ? Number(u.get('year')) : Number(today().slice(0, 4)),
      month: u.has('month') ? Number(u.get('month')) : undefined,
      person: u.get('person') ?? undefined,
      net: u.get('net') === '1',
    }))
  })
