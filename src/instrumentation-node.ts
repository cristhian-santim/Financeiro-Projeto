import { dataDir, getDb } from '@/server/db'
import { backupDir, scheduleDailyBackup } from '@/server/backup'

/** Só no runtime Node: agenda o backup diário (desligue com FINANCEIRO_BACKUP=off). */
export function startBackups(): void {
  console.log(`Meu Financeiro: dados em ${dataDir()}`)
  if (process.env.FINANCEIRO_BACKUP === 'off') return
  scheduleDailyBackup(getDb, backupDir(), Number(process.env.FINANCEIRO_BACKUP_KEEP ?? 14))
}
