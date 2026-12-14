import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { handle } from '@/server/route'
import { backupChunks } from '@/server/export/backup'
import { streamResponse } from '@/server/export/response'

export const dynamic = 'force-dynamic'

/** O banco inteiro no formato do backup JSON do app antigo (valores em reais), enviado em fluxo, para baixar. */
export const GET = (req: Request) =>
  handle(req, () =>
    streamResponse(backupChunks(getDb()), {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="backup-financeiro-${today()}.json"`,
      'cache-control': 'no-store',
    }),
  )
