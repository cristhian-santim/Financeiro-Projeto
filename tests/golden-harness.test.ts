import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = (process.env.FINANCEIRO_DATA_DIR ?? '~/Documents/meu-financeiro-dados').replace(/^~/, os.homedir())
export const legacyHtml = process.env.LEGACY_HTML ?? path.join(dataDir, 'Meu-Financeiro.legacy.html')

test('golden harness reproduz o fixture sintético', () => {
  if (!fs.existsSync(legacyHtml)) {
    throw new Error(`HTML do app antigo não encontrado em ${legacyHtml}. Defina LEGACY_HTML ou copie o arquivo para a pasta de dados.`)
  }
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'golden-')), 'golden.json')
  execFileSync('node', ['tools/legacy-golden/generate.mjs', legacyHtml, 'tests/fixtures/synthetic-backup.json', out], { stdio: 'pipe' })
  const generated = JSON.parse(fs.readFileSync(out, 'utf8'))
  const committed = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-golden.json', 'utf8'))
  expect(generated).toEqual(committed)
})

test('golden do fixture tem valores em centavos inteiros nos totais', () => {
  const g = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-golden.json', 'utf8'))
  const t = g.totals['2026']
  expect(Number.isInteger(t.D) && Number.isInteger(t.R)).toBe(true)
  expect(t.R).toBeGreaterThan(0)
})

test('totais do golden batem com soma independente em centavos inteiros', () => {
  const b = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-backup.json', 'utf8'))
  const g = JSON.parse(fs.readFileSync('tests/fixtures/synthetic-golden.json', 'utf8'))
  const live = b.tx.filter((t: any) => !t.h && t.ps !== 'cancel' && t.d.startsWith('2026-'))
  const sum = (type: string) => live.filter((t: any) => t.t === type).reduce((s: number, t: any) => s + Math.round(t.v * 100), 0)
  expect(g.totals['2026']).toEqual({ D: sum('D'), R: sum('R') })
})
