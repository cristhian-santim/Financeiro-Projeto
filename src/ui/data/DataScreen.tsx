'use client'
import { useState } from 'react'
import { DEFAULT_CFG } from '@/domain/config'
import { apiDownload } from '@/ui/api'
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

/** Dados e backup (`pDados`): Excel e backup .json baixados do servidor, com o último backup registrado em `meta.lastBackup`. */
export function DataScreen({ now = Date.now, save = saveBlob }: { today?: string; now?: () => number; save?: (blob: Blob, filename: string) => void }) {
  const { toast } = useToast()
  const meta = useSetting<Meta>('meta')
  const cfg = useSetting<CfgValue>('cfg', DEFAULT_CFG as Partial<CfgValue>)
  const [busy, setBusy] = useState<'xlsx' | 'json' | null>(null)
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
    </>
  )
}
