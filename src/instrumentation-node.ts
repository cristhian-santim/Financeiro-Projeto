import path from 'node:path'
import { dataDir, getDb } from '@/server/db'
import { scheduleDailyBackup } from '@/server/backup'

/** Só no runtime Node: agenda o backup diário (desligue com FINANCEIRO_BACKUP=off). */
export function startBackups(): void {
  if (process.env.FINANCEIRO_BACKUP === 'off') return
  scheduleDailyBackup(getDb, process.env.FINANCEIRO_BACKUP_DIR ?? path.join(dataDir(), 'backups'), Number(process.env.FINANCEIRO_BACKUP_KEEP ?? 14))
}
