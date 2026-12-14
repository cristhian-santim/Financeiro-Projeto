'use client'
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { formatBRL } from '@/domain/money'
import { PALETTE } from '@/domain/config'
import { ApiError, apiFetch } from '@/ui/api'
import { queryKeys } from '@/ui/queryKeys'
import { useToast } from '@/ui/shell/Toast'
import { useCategories, type CategoryRow } from '@/ui/transactions/hooks'

/** Categorias (`pCats`): criar, renomear, trocar a cor, mesclar e excluir (exclusão em dois cliques). */
export function CategoriesScreen() {
  const cats = useCategories().data
  const { toast } = useToast()
  const qc = useQueryClient()
  const [armed, setArmed] = useState<number | null>(null)
  const [nn, setNn] = useState('')
  const [nt, setNt] = useState<'D' | 'R'>('D')
  const [nc, setNc] = useState<string | null>(null)
  const [merge, setMerge] = useState<Record<number, string>>({})

  useEffect(() => {
    if (armed === null) return
    const t = setTimeout(() => setArmed(null), 3000)
    return () => clearTimeout(t)
  }, [armed])

  const refresh = () => Promise.all([queryKeys.all.categories, queryKeys.all.transactions, queryKeys.all.summary, queryKeys.all.budgets, queryKeys.all.cards, queryKeys.all.agenda].map((k) => qc.invalidateQueries({ queryKey: k })))
  const onError = (e: unknown) => { toast(e instanceof ApiError ? e.message : 'Algo deu errado.'); void refresh() }
  const create = useMutation({ mutationFn: (b: object) => apiFetch('/categories', { method: 'POST', body: b }), onSuccess: () => { setNn(''); toast('Categoria criada.'); return refresh() }, onError })
  const patch = useMutation({ mutationFn: ({ c, body }: { c: CategoryRow; body: object }) => apiFetch(`/categories/${c.id}`, { method: 'PATCH', body, rev: c.rev }), onSuccess: refresh, onError })
  const del = useMutation({ mutationFn: (c: CategoryRow) => apiFetch(`/categories/${c.id}`, { method: 'DELETE', rev: c.rev }), onSuccess: () => { toast('Categoria excluída.'); return refresh() }, onError })
  const mrg = useMutation({
    mutationFn: ({ c, into }: { c: CategoryRow; into: string }) => apiFetch<{ moved: number }>(`/categories/${c.id}/merge`, { method: 'POST', body: { into } }).then((r) => ({ ...r, c, into })),
    onSuccess: (r) => { toast(`${r.moved} lançamento(s) movido(s) para ${r.into}. A categoria "${r.c.n}" foi removida.`); return refresh() },
    onError,
  })

  if (!cats) return <div className="card"><p className="mut">Carregando…</p></div>
  const submit = () => {
    if (!nn.trim()) return toast('Dê um nome à categoria.')
    create.mutate({ n: nn.trim(), t: nt, ...(nc ? { c: nc } : {}) })
  }
  const section = (t: 'D' | 'R', title: string) => (
    <div className="card">
      <h3>{title}</h3>
      <div className="tw"><table><tbody>
        {cats.filter((c) => c.t === t).map((c) => (
          <tr key={c.id}>
            <td style={{ width: 56 }}><input type="color" defaultValue={c.c} aria-label={`Cor ${c.n}`} onBlur={(e) => e.target.value !== c.c && patch.mutate({ c, body: { c: e.target.value } })} /></td>
            <td><input key={`${c.id}-${c.n}`} defaultValue={c.n} aria-label={`Nome ${c.n}`} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.n) patch.mutate({ c, body: { n: v } }); else e.target.value = c.n }} /></td>
            <td className="mut" style={{ whiteSpace: 'nowrap' }}>{c.count} lançamento(s) · {formatBRL(c.total)}</td>
            <td className="r" style={{ whiteSpace: 'nowrap' }}>
              <select aria-label={`Mesclar ${c.n} em`} style={{ width: 150 }} value={merge[c.id] ?? ''} onChange={(e) => setMerge({ ...merge, [c.id]: e.target.value })}>
                <option value="">Mesclar em…</option>
                {cats.filter((x) => x.id !== c.id && x.t === c.t).map((x) => <option key={x.id}>{x.n}</option>)}
              </select>
              <button className="lk" onClick={() => (merge[c.id] ? mrg.mutate({ c, into: merge[c.id] }) : toast('Escolha a categoria de destino.'))}>Mesclar</button>
              <button className={`lk ${armed === c.id ? 'dg' : ''}`} aria-label={armed === c.id ? undefined : `Excluir ${c.n}`} onClick={() => (armed === c.id ? (setArmed(null), del.mutate(c)) : setArmed(c.id))}>
                {armed === c.id ? 'Confirmar' : 'Excluir'}
              </button>
            </td>
          </tr>
        ))}
      </tbody></table></div>
    </div>
  )
  return (
    <>
      <div className="card"><h3>Nova categoria</h3>
        <div className="row">
          <label style={{ flex: '2 1 180px' }}>Nome<input aria-label="Nome da nova categoria" placeholder="Ex.: Pets" value={nn} onChange={(e) => setNn(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} /></label>
          <label>Tipo<select aria-label="Tipo" value={nt} onChange={(e) => setNt(e.target.value as 'D' | 'R')}><option value="D">Despesa</option><option value="R">Receita</option></select></label>
          <label style={{ flex: '0 0 60px' }}>Cor<input type="color" aria-label="Cor da nova categoria" value={nc ?? PALETTE[cats.length % PALETTE.length]} onChange={(e) => setNc(e.target.value)} /></label>
          <button className="b" onClick={submit}>Criar</button>
        </div>
      </div>
      {section('D', 'Despesas')}
      {section('R', 'Receitas')}
    </>
  )
}
