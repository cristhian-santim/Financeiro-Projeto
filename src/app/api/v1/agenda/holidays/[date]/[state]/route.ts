import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { setHolidayEnabled } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ date: string; state: string }> }) =>
  handle(req, async ({ app }) => {
    const { date, state } = await params
    setHolidayEnabled(getDb(), app, date, state)
    return json({ date, state })
  })
