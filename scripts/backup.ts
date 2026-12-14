import path from 'node:path'
import { dataDir, getDb } from '../src/server/db'
import { backupNow } from '../src/server/backup'

const dir = process.env.FINANCEIRO_BACKUP_DIR ?? path.join(dataDir(), 'backups')
console.log(backupNow(getDb(), dir, Number(process.env.FINANCEIRO_BACKUP_KEEP ?? 14)))
