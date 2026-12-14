import fs from 'node:fs'
import path from 'node:path'
import { dataDir, type Db } from '@/server/db'

/** Pasta dos backups: `FINANCEIRO_BACKUP_DIR` ou `<pasta de dados>/backups`. */
export const backupDir = (): string => process.env.FINANCEIRO_BACKUP_DIR ?? path.join(dataDir(), 'backups')

const NAME = /^financeiro-\d{8}-\d{6}-\d{3}\.db$/
const DAY = 24 * 3_600_000

const stamp = (d: Date) => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}-${p(d.getUTCMilliseconds(), 3)}`
}

/** Nomes dos backups da pasta, do mais antigo para o mais novo (o carimbo no nome ordena). */
export function listBackups(dir: string): string[] {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => NAME.test(f)).sort() : []
}

/**
 * Copia o banco inteiro e consistente para um arquivo datado (`VACUUM INTO`, seguro com o servidor escrevendo)
 * e apaga as cópias mais antigas, mantendo as `keep` mais novas. Devolve o caminho do arquivo criado.
 */
export function backupNow(db: Db, dir: string, keep = 14, now: Date = new Date()): string {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const f of fs.readdirSync(dir)) if (f.startsWith('financeiro-') && f.endsWith('.db.partial')) fs.rmSync(path.join(dir, f), { force: true })

  // nunca sobrescreve: no mesmo milissegundo (ou com o relógio atrás) avança até um nome livre e mais novo que todos
  const newest = listBackups(dir).pop()
  let t = now.getTime()
  let file = path.join(dir, `financeiro-${stamp(new Date(t))}.db`)
  while (fs.existsSync(file) || (newest && path.basename(file) <= newest)) {
    t += 1
    file = path.join(dir, `financeiro-${stamp(new Date(t))}.db`)
  }

  const partial = `${file}.partial` // só vira backup (rename) depois de completo
  db.$client.exec(`VACUUM INTO '${partial.replace(/'/g, "''")}'`)
  fs.chmodSync(partial, 0o600)
  fs.renameSync(partial, file)

  const all = listBackups(dir)
  for (const f of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(dir, f), { force: true })
  return file
}

/** Faz o backup só se o mais recente tiver mais de `maxAgeMs` (padrão 24 h) ou não existir. Devolve o arquivo ou `null`. */
export function backupIfDue(db: Db, dir: string, keep = 14, now: Date = new Date(), maxAgeMs = DAY): string | null {
  const last = listBackups(dir).pop()
  if (last && now.getTime() - fs.statSync(path.join(dir, last)).mtimeMs < maxAgeMs) return null
  return backupNow(db, dir, keep, now)
}

/** Agenda o backup diário: confere ao subir e a cada hora (o Mac pode estar dormindo à hora marcada). */
export function scheduleDailyBackup(getDb: () => Db, dir: string, keep = 14, log: (m: string) => void = console.log): NodeJS.Timeout {
  const tick = () => {
    try {
      const f = backupIfDue(getDb(), dir, keep)
      if (f) log(`[backup] ${f}`)
    } catch (e) {
      log(`[backup] falhou: ${(e as Error).message}`)
    }
  }
  tick()
  const timer = setInterval(tick, 3_600_000)
  timer.unref()
  return timer
}
