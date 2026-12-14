'use client'
import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { DEFAULT_CFG } from '@/domain/config'
import { apiFetch } from '@/ui/api'
import { useAgendaParams } from '@/ui/agenda/hooks'
import { fdt } from '@/ui/format'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { useTwoClick } from '@/ui/useTwoClick'
import { HOME_LABELS, HOME_ROUTES } from './homeRoutes'
import { useSetting, type CfgValue } from './useSetting'

const ACCS: [string, string][] = [['Esmeralda', '#0d7f5f'], ['Azul', '#2563eb'], ['Índigo', '#4f46e5'], ['Roxo', '#7c3aed'], ['Rosa', '#db2777'], ['Laranja', '#d9480f'], ['Turquesa', '#0e7490'], ['Grafite', '#374151']]
const APPEARANCE = ['theme', 'acc', 'side', 'dens', 'fs', 'priv'] as const

type TokenInfo = { name: string; createdAt: number; revokedAt: number | null }
const tokensKey = ['tokens'] as const

function Row({ t, d, children }: { t: string; d?: string; children: ReactNode }) {
  return <div className="sg"><div><b>{t}</b>{d && <small>{d}</small>}</div><div>{children}</div></div>
}

function Tokens() {
  const { toast } = useToast()
  const qc = useQueryClient()
  const rev = useTwoClick(3000)
  const q = useQuery({ queryKey: tokensKey, queryFn: () => apiFetch<{ items: TokenInfo[] }>('/tokens'), select: (d) => d.items })
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)

  const create = async () => {
    if (!name.trim()) return toast('Dê um nome ao app.')
    try {
      setFresh(await apiFetch<{ name: string; token: string }>('/tokens', { method: 'POST', body: { name } }))
      setName('')
      await qc.invalidateQueries({ queryKey: tokensKey })
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const revoke = async (n: string) => {
    try {
      await apiFetch(`/tokens/${encodeURIComponent(n)}`, { method: 'DELETE' })
      await qc.invalidateQueries({ queryKey: tokensKey })
      toast('Token revogado.')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <div className="card">
      <h3>Apps e tokens</h3>
      <p className="mut sm">Cada app que acessa a API pela rede local usa o próprio token (cabeçalho <code>Authorization: Bearer</code>). Revogar corta o acesso na hora.</p>
      {fresh && (
        <div className="note" role="alert">
          <div>Token de <b>{fresh.name}</b>. Copie agora: ele não será mostrado de novo.</div>
          <code data-testid="new-token" style={{ display: 'block', margin: '8px 0', wordBreak: 'break-all' }}>{fresh.token}</code>
          <button className="b s" onClick={() => setFresh(null)}>Fechar</button>
        </div>
      )}
      <div className="row" style={{ marginBottom: 12 }}>
        <input aria-label="Nome do app" placeholder="Nome do app (ex.: Atalho do celular)" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void create() }} />
        <button className="b" onClick={create}>Criar token</button>
      </div>
      <table>
        <thead><tr><th>App</th><th>Criado em</th><th>Situação</th><th /></tr></thead>
        <tbody>
          {(q.data ?? []).map((t) => (
            <tr key={t.name}>
              <td>{t.name}</td>
              <td>{fdt(new Date(t.createdAt).toLocaleDateString('sv-SE'))}</td>
              <td>{t.revokedAt ? 'revogado' : 'ativo'}</td>
              <td>
                {!t.revokedAt && (
                  <button className={`lk ${rev.armed === t.name ? 'dg' : ''}`} onClick={() => rev.press(t.name, () => void revoke(t.name))}>
                    {rev.armed === t.name ? 'Confirmar revogação' : 'Revogar'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Configurações (`pConf`): aparência, tela inicial, fatura do cartão, lembrete de backup e tokens de apps. */
export function SettingsScreen() {
  const { toast } = useToast()
  const cfgQ = useSetting<CfgValue>('cfg', DEFAULT_CFG as Partial<CfgValue>)
  const params = useAgendaParams()
  const qc = useQueryClient()
  const c = cfgQ.data?.value
  if (!c) return <p className="mut">Carregando…</p>

  const set = async (patch: Record<string, unknown>) => {
    try {
      await cfgQ.save({ ...c, ...patch } as CfgValue)
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const seg = (k: string, label: string, opts: [unknown, string][]) => (
    <div className="seg" role="group" aria-label={label}>
      {opts.map(([v, n]) => (
        <button key={String(v)} className={String(c[k]) === String(v) ? 'on' : ''} aria-pressed={String(c[k]) === String(v)} onClick={() => set({ [k]: v })}>{n}</button>
      ))}
    </div>
  )
  const acc = String(c.acc).toLowerCase()
  const par = (k: 'close' | 'due') => (
    <input
      type="number" min={1} max={31} defaultValue={params.data?.[k] ?? (k === 'close' ? 15 : 20)} key={`${k}-${params.data?.[k]}`}
      aria-label={k === 'close' ? 'Dia do fechamento' : 'Dia do vencimento'}
      onBlur={async (e) => {
        const n = Math.round(+e.target.value)
        if (!params.data || !(n >= 1 && n <= 31) || n === params.data[k]) return
        try {
          await apiFetch('/agenda/params', { method: 'PUT', body: { close: params.data.close, due: params.data.due, [k]: n }, rev: params.data.rev })
          await qc.invalidateQueries({ queryKey: queryKeys.all.agenda })
        } catch (err) {
          toast((err as Error).message)
        }
      }}
    />
  )

  return (
    <>
      <div className="card">
        <h3>Aparência</h3>
        <Row t="Tema" d="Claro, escuro ou o mesmo do seu computador.">{seg('theme', 'Tema', [['light', 'Claro'], ['dark', 'Escuro'], ['auto', 'Automático']])}</Row>
        <Row t="Cor de destaque" d="Botões, links, seleção e menu.">
          <div className="sw" role="group" aria-label="Cor de destaque">
            {ACCS.map(([n, x]) => (
              <button key={x} title={n} aria-label={n} className={acc === x ? 'on' : ''} style={{ background: x }} onClick={() => set({ acc: x })}>{acc === x ? '✓' : ''}</button>
            ))}
            <label className="chk" title="Escolher outra cor"><input type="color" value={String(c.acc)} aria-label="Cor personalizada" onChange={(e) => set({ acc: e.target.value })} /> Outra cor</label>
          </div>
        </Row>
        <Row t="Menu lateral" d="Cor de fundo do menu à esquerda.">{seg('side', 'Menu lateral', [['dark', 'Escuro'], ['accent', 'Cor de destaque'], ['light', 'Claro']])}</Row>
        <Row t="Tamanho do texto">{seg('fs', 'Tamanho do texto', [['normal', 'Normal'], ['large', 'Grande']])}</Row>
        <Row t="Densidade das listas" d="Compacta mostra mais linhas na tela.">{seg('dens', 'Densidade das listas', [['normal', 'Confortável'], ['compact', 'Compacta']])}</Row>
        <Row t="Ocultar valores" d="Desfoca os valores na tela (útil para mostrar o app a alguém). Também está no ícone de olho, no topo.">{seg('priv', 'Ocultar valores', [[false, 'Mostrar'], [true, 'Ocultar']])}</Row>
        <div style={{ marginTop: 12 }}>
          <button className="b s" onClick={async () => { await set(Object.fromEntries(APPEARANCE.map((k) => [k, DEFAULT_CFG[k]]))); toast('Aparência restaurada ao padrão.') }}>Restaurar aparência padrão</button>
        </div>
      </div>

      <div className="card">
        <h3>Ao abrir o app</h3>
        <Row t="Tela inicial" d="Em qual tela o app abre.">
          <select aria-label="Tela inicial" value={String(c.home)} onChange={(e) => set({ home: e.target.value })}>
            {Object.keys(HOME_ROUTES).map((k) => <option key={k} value={k}>{HOME_LABELS[k]}</option>)}
          </select>
        </Row>
        <Row t="Saldo padrão nos gráficos">{seg('accDef', 'Saldo padrão nos gráficos', [[false, 'Do ano'], [true, 'Acumulado']])}</Row>
        <Row t="Meses estimados nos totais" d="Incluir os meses futuros (estimados) nos totais dos gráficos.">{seg('inc', 'Meses estimados nos totais', [[false, 'Não incluir'], [true, 'Incluir']])}</Row>
        <Row t="Primeiro dia da semana" d="Usado no calendário da Agenda.">{seg('wk0', 'Primeiro dia da semana', [[1, 'Segunda'], [0, 'Domingo']])}</Row>
      </div>

      <div className="card">
        <h3>Cartão de crédito</h3>
        <Row t="Fechamento da fatura" d="Compra até esse dia entra na fatura do mês; depois, na do mês seguinte.">{par('close')}</Row>
        <Row t="Vencimento da fatura" d="Dia em que a fatura aparece na Agenda e as parcelas entram nas despesas.">{par('due')}</Row>
      </div>

      <div className="card">
        <h3>Backup e avisos</h3>
        <Row t="Lembrete de backup" d="Avisa quando faz muito tempo desde o último backup.">
          <select aria-label="Lembrete de backup" value={String(c.bkd)} onChange={(e) => set({ bkd: +e.target.value })}>
            {[[7, 'A cada 7 dias'], [14, 'A cada 14 dias'], [30, 'A cada 30 dias'], [0, 'Não lembrar']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </Row>
        <Row t="Backup e exportação" d="Baixar backup e exportar para Excel."><Link className="b s" href="/dados">Abrir Dados e backup</Link></Row>
      </div>

      <Tokens />
    </>
  )
}
