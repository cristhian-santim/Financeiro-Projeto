import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { handle } from '@/server/route'
import { buildIcs } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) =>
  handle(req, () =>
    new Response(buildIcs(getDb(), today()), {
      headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="agenda-financeiro.ics"' },
    }),
  )
