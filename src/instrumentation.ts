// Roda uma vez quando o servidor Next sobe (não no build).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.FINANCEIRO_BACKUP === 'off') return
  const [{ getDb, dataDir }, { scheduleDailyBackup }, path] = await Promise.all([import('@/server/db'), import('@/server/backup'), import('node:path')])
  scheduleDailyBackup(getDb, process.env.FINANCEIRO_BACKUP_DIR ?? path.join(dataDir(), 'backups'), Number(process.env.FINANCEIRO_BACKUP_KEEP ?? 14))
}
