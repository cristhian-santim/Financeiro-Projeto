import { test, expect } from 'vitest'
import { spawn } from 'node:child_process'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(__dirname, '../..')

/** Sobe o filho (um único processo node: o wrapper do tsx deixaria um neto vivo depois do SIGKILL) gravando, espera `minBatches` lotes confirmados e o mata com SIGKILL (sem chance de fechar nada). */
function runAndKill(dataDir: string, minBatches: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/crash-writer.ts'], { cwd: root, env: { ...process.env, FINANCEIRO_DATA_DIR: dataDir }, stdio: ['ignore', 'pipe', 'inherit'] })
    let seen = 0, buf = ''
    child.stdout.on('data', (d) => {
      buf += d
      seen = buf.split('\n').filter((l) => l.startsWith('ok ')).length
      if (seen >= minBatches) child.kill('SIGKILL')
    })
    child.on('error', reject)
    child.on('exit', (_c, signal) => (signal === 'SIGKILL' ? resolve(seen) : reject(new Error(`filho saiu sem ser morto (${signal})`))))
  })
}

// no Windows `kill('SIGKILL')` não reporta o sinal como no Unix: o teste de queda de energia roda só em macOS/Linux
test.skipIf(process.platform === 'win32')('SIGKILL no meio da gravação: o banco reabre íntegro e só tem lotes completos (3 lançamentos + 1 log)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-crash-'))
  try {
    for (const round of [1, 2, 3]) {
      const seen = await runAndKill(dir, 20 * round)
      expect(seen).toBeGreaterThanOrEqual(20 * round)
      const c = new Database(path.join(dir, 'financeiro.db'))
      try {
        expect(c.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
        const tx = (c.prepare("select count(*) n from transactions where c = 'Teste'").get() as { n: number }).n
        const lotes = (c.prepare("select count(*) n from log where app = 'crash'").get() as { n: number }).n
        expect(tx % 3).toBe(0)
        expect(tx).toBe(lotes * 3)
        expect(lotes).toBeGreaterThanOrEqual(seen) // tudo que o filho confirmou está no disco
      } finally { c.close() }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}, 60_000)
