import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as schema from './schema'

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database }

const migrationsFolder = path.join(process.cwd(), 'drizzle')

/**
 * Onde ficam o banco, os backups e os tokens. Uma só regra para tudo (servidor, `token:create`, `import`, `backup`),
 * senão cada um abriria um banco diferente e o token criado por um não valeria no outro.
 * No Windows o padrão é `C:\meu-financeiro-dados`: `Documentos` costuma ser sincronizado pelo OneDrive, que corrompe SQLite em uso.
 */
export function defaultDataDir(platform: string = process.platform, env: Record<string, string | undefined> = process.env, home: string = os.homedir()): string {
  const set = env.FINANCEIRO_DATA_DIR
  if (set) return set.replace(/^~/, home)
  if (platform === 'win32') return path.win32.join(env.SystemDrive || 'C:', 'meu-financeiro-dados')
  return path.join(home, 'Documents', 'meu-financeiro-dados')
}

export function dataDir(): string {
  const dir = defaultDataDir()
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function open(file: string): Db {
  const sqlite = new Database(file)
  if (file !== ':memory:') sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = FULL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  // minúsculas com acento, como o toLowerCase() do app antigo (o lower() do SQLite só trata ASCII)
  sqlite.function('lc', { deterministic: true }, (s) => (s == null ? '' : String(s).toLowerCase()))
  // busca: minúsculas e sem acento ("vitória" = "vitoria")
  sqlite.function('norm', { deterministic: true }, (s) => (s == null ? '' : String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))
  const db = drizzle(sqlite, { schema }) as Db
  migrate(db, { migrationsFolder })
  return db
}

// Uma única conexão por processo, mesmo com recarga de módulos do modo dev.
const g = globalThis as unknown as { __financeiroDb?: Db }

export function getDb(): Db {
  return (g.__financeiroDb ??= open(path.join(dataDir(), 'financeiro.db')))
}

const stmts = new WeakMap<Database.Database, Map<string, Database.Statement>>()
const MAX_STMTS = 200

/** Statement preparado, reaproveitado por conexão e por texto de SQL (preparar custa mais que executar). */
export function prepared(db: Db, sql: string): Database.Statement {
  let m = stmts.get(db.$client)
  if (!m) stmts.set(db.$client, (m = new Map()))
  let st = m.get(sql)
  if (!st) {
    if (m.size >= MAX_STMTS) m.clear()
    m.set(sql, (st = db.$client.prepare(sql)))
  }
  return st
}

export function closeDb(): void {
  g.__financeiroDb?.$client.close()
  g.__financeiroDb = undefined
}

/** Troca a conexão global (somente testes). */
export function setDbForTests(db: Db): void {
  g.__financeiroDb = db
}

/** Banco em memória, com as migrações aplicadas (para testes). */
export function createTestDb(): Db {
  return open(':memory:')
}

export { schema }
