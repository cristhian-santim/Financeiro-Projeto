import { describe, expect, test, beforeAll } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as XLSX from 'xlsx'
import { createTestDb, type Db } from '@/server/db'
import { backupChunks } from '@/server/export/backup'
import { buildXlsx } from '@/server/export/xlsx'
import { zip } from '@/server/export/zip'
import { exportLegacy } from '@/server/import/exportLegacy'
import { txBatches } from '@/server/export/txBatches'
import { seedLarge } from '../../scripts/seed-large'

const collect = async (g: AsyncIterable<Uint8Array | string> | Iterable<Uint8Array | string>) => {
  const parts: Buffer[] = []
  for await (const c of g) parts.push(typeof c === 'string' ? Buffer.from(c) : Buffer.from(c))
  return Buffer.concat(parts)
}

// o Windows não traz `unzip`; lá o xlsx lido de volta pelo SheetJS (abaixo) já prova o zip
const HAS_UNZIP = spawnSync('unzip', ['-v'], { stdio: 'ignore' }).status === 0

describe('zip em fluxo', () => {
  test.skipIf(!HAS_UNZIP)('o unzip do sistema aceita o arquivo e os CRCs e conteúdos conferem (texto, acentos e binário grande)', async () => {
    const big = Buffer.alloc(300_000)
    for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff
    const buf = await collect(zip([
      { name: 'a.txt', chunks: ['olá, ', 'mundo ✓'] },
      { name: 'dir/vazio.txt', chunks: [] },
      { name: 'dir/grande.bin', chunks: (function* () { for (let i = 0; i < big.length; i += 65536) yield big.subarray(i, i + 65536) })() },
    ]))
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'))
    try {
      fs.writeFileSync(path.join(dir, 't.zip'), buf)
      expect(execFileSync('unzip', ['-tq', path.join(dir, 't.zip')]).toString()).toMatch(/No errors detected/)
      expect(execFileSync('unzip', ['-p', path.join(dir, 't.zip'), 'a.txt']).toString()).toBe('olá, mundo ✓')
      expect(execFileSync('unzip', ['-p', path.join(dir, 't.zip'), 'dir/grande.bin'], { maxBuffer: 1 << 24 }).equals(big)).toBe(true)
      expect(execFileSync('unzip', ['-p', path.join(dir, 't.zip'), 'dir/vazio.txt']).length).toBe(0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  test('erro ao produzir uma entrada interrompe o fluxo (não fica pendurado)', async () => {
    const boom = (async function* () { yield 'x'; throw new Error('falhou') })()
    await expect(collect(zip([{ name: 'x.txt', chunks: boom }]))).rejects.toThrow('falhou')
  })
})

describe('leitura em lotes e exportações com volume que cruza vários lotes', () => {
  let db: Db
  beforeAll(() => {
    process.env.FINANCEIRO_TODAY = '2026-12-14'
    db = createTestDb()
    seedLarge(db, 4_500) // 3 lotes de 2.000, com datas repetidas entre lotes
    db.$client.prepare("update transactions set h = 1 where rowid % 7 = 0").run()
  })

  test.each([[false], [true]])('txBatches (por data=%s) devolve cada lançamento uma vez, na ordem certa', (byDate) => {
    const ids: string[] = []
    let prev = ''
    for (const b of txBatches(db, { byDate, size: 1000 })) for (const t of b) { ids.push(t.id); if (byDate) { expect(t.d >= prev).toBe(true); prev = t.d } }
    expect(ids).toHaveLength(4_500)
    expect(new Set(ids).size).toBe(4_500)
  })
  test('lotes só de visíveis ou só de ocultos', () => {
    const n = (hidden: boolean) => [...txBatches(db, { hidden, size: 500 })].reduce((s, b) => s + b.length, 0)
    expect(n(true)).toBe((db.$client.prepare('select count(*) c from transactions where h = 1').get() as { c: number }).c)
    expect(n(false) + n(true)).toBe(4_500)
  })

  test('backup em fluxo é o mesmo JSON de exportLegacy', async () => {
    expect(JSON.parse((await collect(backupChunks(db))).toString())).toEqual(exportLegacy(db))
  })

  test('Excel em fluxo: o .xlsx abre e traz todos os lançamentos visíveis e os ocultos, com os totais do banco', async () => {
    const wb = XLSX.read(await collect(buildXlsx(db, '2026-12-14')), { type: 'buffer', cellDates: true })
    const rows = (n: string) => XLSX.utils.sheet_to_json<any[]>(wb.Sheets[n], { header: 1, defval: null }) as any[][]
    const vis = db.$client.prepare("select count(*) c, sum(case t when 'R' then v else 0 end) r, sum(case t when 'D' then v else 0 end) d from transactions where h is null or h = 0").get() as { c: number; r: number; d: number }
    const l = rows('Lançamentos')
    expect(l.length - 1).toBe(vis.c)
    expect(Math.round(l.slice(1).reduce((s, r) => s + (r[5] ?? 0), 0) * 100)).toBe(vis.r)
    expect(Math.round(l.slice(1).reduce((s, r) => s + (r[6] ?? 0), 0) * 100)).toBe(vis.d)
    expect(rows('Histórico diário (planilhas)').length - 1).toBe(4_500 - vis.c)
    // o resumo mensal fecha com os lançamentos (receitas − despesas = saldo, e soma = total)
    const res = rows('Resumo mensal').slice(1)
    expect(Math.round(res.reduce((s, r) => s + r[2], 0) * 100)).toBe(vis.r)
    expect(Math.round(res.reduce((s, r) => s + r[3], 0) * 100)).toBe(vis.d)
  })
})
