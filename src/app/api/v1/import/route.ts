import path from 'node:path'
import { requireSession } from '@/server/auth'
import { backupDir, backupNow } from '@/server/backup'
import { getDb } from '@/server/db'
import { HttpError, json } from '@/server/http'
import { extractLegacyState } from '@/server/import/fromLegacyHtml'
import { importState, legacyMigrationsMissing } from '@/server/import/importState'
import { handle, readJson } from '@/server/route'

export const dynamic = 'force-dynamic'

/**
 * Substitui TODOS os dados pelo backup .json do app antigo, ou pelos dados embutidos no `Meu-Financeiro.html` dele
 * (`html`), na aba Dados → Importar. Só pela interface (cookie de sessão),
 * com `replaceAll: true` explícito. Antes de apagar, guarda uma cópia do banco atual na pasta de backups; a importação
 * roda numa transação, então se o arquivo tiver defeito nada muda. Os tokens de API não são tocados.
 */
export const POST = (req: Request) =>
  handle(req, async (who) => {
    requireSession(who)
    const b = (await readJson(req)) as { replaceAll?: unknown; state?: unknown; html?: unknown } | null
    if (!b || b.replaceAll !== true) throw new HttpError(400, 'validation', 'Para substituir os dados, envie replaceAll: true junto com o backup.')
    let st = b.state as Record<string, unknown> | null
    if (typeof b.html === 'string') {
      // o próprio Meu-Financeiro.html do app antigo: os dados estão embutidos nele
      try { st = extractLegacyState(b.html) } catch (e) { throw new HttpError(400, 'validation', (e as Error).message) }
    }
    if (!st || typeof st !== 'object' || !Array.isArray(st.tx) || !Array.isArray(st.cats)) {
      throw new HttpError(400, 'validation', 'Este arquivo não parece um backup do Meu Financeiro (faltam as listas de lançamentos e categorias).')
    }
    const db = getDb()
    const saved = path.basename(backupNow(db, backupDir()))
    let report
    try {
      report = importState(db, st)
    } catch (e) {
      throw new HttpError(400, 'import_failed', `Não foi possível importar: ${(e as Error).message}`)
    }
    const missing = legacyMigrationsMissing(st)
    const warnings = missing.length
      ? [`Este backup não passou pelas migrações ${missing.join(', ')} do app antigo. Abra o app antigo, exporte um backup novo (Dados) e importe esse, senão os números podem não bater.`]
      : []
    return json({ report, backup: saved, warnings })
  })
