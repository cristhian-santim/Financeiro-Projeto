import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { HttpError, json } from '@/server/http'
import { handle } from '@/server/route'
import { listHolidays } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) =>
  handle(req, () => {
    const y = new URL(req.url).searchParams.get('year')
    const year = y ? Number(y) : Number(today().slice(0, 4))
    if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new HttpError(400, 'validation', 'year inválido.')
    return json(listHolidays(getDb(), year))
  })
