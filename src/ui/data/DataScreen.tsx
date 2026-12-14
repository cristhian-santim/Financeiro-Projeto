'use client'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { DEFAULT_CFG } from '@/domain/config'
import { apiDownload, apiFetch } from '@/ui/api'
import { localToday } from '@/ui/format'
import { useToast } from '@/ui/shell/Toast'
import { useSetting, type CfgValue } from './useSetting'

type Meta = Record<string, unknown> & { lastBackup?: number }
const DAY = 864e5

/** Entrega o arquivo ao navegador (link temporário). */
export function saveBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Dias desde o último backup; nulo se nunca. */
export const daysSince = (last: number | undefined, now: number): number | null => (last ? Math.max(0, Math.floor((now - last) / DAY)) : null)
/** Há aviso de backup? `bkd` 0 desliga o lembrete (`bkdue` do app antigo). */
export const backupDue = (days: number | null, bkd: number): boolean => bkd > 0 && (days === null || days >= bkd)

type Pending = { name: string; state?: Record<string, unknown>; html?: string; tx?: number; cats?: number }
type ImportResult = { report: Record<string, number>; backup: string; warnings: string[] }

/** Dados e backup (`pDados`): Excel e backup .json baixados do servidor, com o último backup registrado em `meta.lastBackup`. */
export function DataScreen({ now = Date.now, save = saveBlob }: { today?: string; now?: () => number; save?: (blob: Blob, filename: string) => void }) {
  const { toast } = useToast()
  const meta = useSetting<Meta>('meta')
  const cfg = useSetting<CfgValue>('cfg', DEFAULT_CFG as Partial<CfgValue>)
  const [busy, setBusy] = useState<'xlsx' | 'json' | null>(null)
  const qc = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState<ImportResult | null>(null)
  const loaded = meta.data && cfg.data
  const days = loaded ? daysSince(meta.data!.value.lastBackup, now()) : null

  const run = async (kind: 'xlsx' | 'json') => {
    setBusy(kind)
    try {
      const f = await apiDownload(kind === 'json' ? '/export/backup' : '/export/xlsx', kind === 'json' ? `backup-financeiro-${localToday()}.json` : 'Controle_Financeiro.xlsx')
      save(f.blob, f.filename)
      if (kind === 'json') {
        const cur = meta.data ?? (await meta.refetch()).data
        if (cur) await meta.save({ ...cur.value, lastBackup: now() })
      }
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  /** Lê o arquivo escolhido e confere se parece um backup, sem enviar nada ainda. */
  const pick = async (f: File | undefined) => {
    setDone(null)
    setPending(null)
    setFileError(null)
    if (!f) return
    if (/\.html?$/i.test(f.name)) {
      // o Meu-Financeiro.html do app antigo: os dados estão dentro dele; o servidor extrai
      const html = await f.text()
      if (!html.includes('id="seed"')) return setFileError('Esse HTML não parece ser o Meu Financeiro antigo (não achei os dados embutidos). Escolha o arquivo Meu-Financeiro.html original ou um backup .json.')
      return setPending({ name: f.name, html })
    }
    let state: unknown
    try {
      state = JSON.parse(await f.text())
    } catch {
      return setFileError('Esse não é um arquivo JSON válido. Escolha o backup (.json) exportado pelo app antigo (Dados → backup).')
    }
    const s = state as Record<string, unknown> | null
    if (!s || typeof s !== 'object' || !Array.isArray(s.tx) || !Array.isArray(s.cats)) {
      return setFileError('Esse arquivo não parece um backup do Meu Financeiro (faltam os lançamentos e as categorias).')
    }
    setPending({ name: f.name, state: s, tx: s.tx.length, cats: s.cats.length })
  }
  const cancel = () => {
    setPending(null)
    if (picker.current) picker.current.value = ''
  }
  const replace = async () => {
    if (!pending) return
    setImporting(true)
    try {
      const r = await apiFetch<ImportResult>('/import', { method: 'POST', body: pending.html !== undefined ? { replaceAll: true, html: pending.html } : { replaceAll: true, state: pending.state } })
      setDone(r)
      toast(`Backup importado: ${r.report.transactions ?? 0} lançamentos.`)
      cancel()
      await qc.invalidateQueries() // tudo o que a tela tinha em cache é do banco antigo
    } catch (e) {
      setFileError((e as Error).message)
      cancel()
    } finally {
      setImporting(false)
    }
  }

  return (
    <>
      {loaded && backupDue(days, cfg.data!.value.bkd as number) && (
        <div className="note">
          {days === null ? 'Você ainda não fez backup dos seus dados.' : `Faz ${days} dia(s) sem backup.`}
        </div>
      )}
      <div className="card">
        <h3>Exportar para Excel</h3>
        <p className="mut sm">Todos os anos: lançamentos, histórico diário das planilhas, resumo mensal, totais por categoria, esperado, cartão, a receber, empréstimos, reembolsos, agenda e feriados.</p>
        <button className="b" disabled={busy !== null} onClick={() => run('xlsx')}>Baixar Excel</button>
      </div>
      <div className="card">
        <h3>Onde ficam seus dados</h3>
        <p className="mut sm">Os dados ficam no banco (SQLite) do servidor deste app, no computador onde ele roda. Outros aparelhos da sua rede local acessam o mesmo banco, pela interface ou pelos apps com token. O backup abaixo é uma cópia em arquivo, no formato do app antigo.</p>
        <p className="sm">Último backup: {loaded ? <b data-testid="last-backup">{days === null ? 'nunca' : days === 0 ? 'hoje' : `há ${days} dia(s)`}</b> : <b>…</b>}</p>
        <button className="b" disabled={busy !== null} onClick={() => run('json')}>Baixar backup (.json)</button>
      </div>
      <div className="card">
        <h3>Importar backup (.json) ou o app antigo (.html)</h3>
        <p className="mut sm">Traz os dados de um backup do app antigo (Dados → backup), de outro computador, ou direto do arquivo <b>Meu-Financeiro.html</b> (os dados estão dentro dele). <b>Substitui todos os dados atuais.</b> Antes de substituir, o app guarda uma cópia do banco atual na pasta de backups.</p>
        <label className="sm" htmlFor="import-file">Arquivo de backup (.json)</label>
        <input id="import-file" ref={picker} type="file" accept=".json,.html,.htm,application/json,text/html" disabled={importing} onChange={(e) => void pick(e.target.files?.[0])} />
        {fileError && <p className="note" role="alert">{fileError}</p>}
        {pending && (
          <div className="note" role="group" aria-label="Confirmar importação">
            {pending.html !== undefined
              ? <p><b>{pending.name}</b>: é o app antigo. Vou extrair os dados que estão dentro dele (lançamentos, cartões, agenda…).</p>
              : <p><b>{pending.name}</b>: {pending.tx} lançamentos e {pending.cats} categorias.</p>}
            <p>Isso substitui todos os dados atuais por esses. Uma cópia do banco de agora é guardada antes.</p>
            <button className="b" disabled={importing} onClick={() => void replace()}>Substituir tudo</button>{' '}
            <button className="b g" disabled={importing} onClick={cancel}>Cancelar</button>
          </div>
        )}
        {done && (
          <div className="note" role="status">
            <p>Pronto: {done.report.transactions ?? 0} lançamentos, {done.report.categories ?? 0} categorias importados. Cópia do banco anterior: <code>{done.backup}</code>.</p>
            {done.warnings.map((w) => <p key={w}>{w}</p>)}
          </div>
        )}
      </div>
    </>
  )
}
