'use client'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

export default function Entrar() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    setEnviando(true)
    try {
      const res = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      if (!res.ok) {
        setErro(res.status === 401 ? 'Token inválido ou revogado.' : 'Não foi possível entrar. Tente de novo.')
        return
      }
      setToken('')
      router.replace('/inicio')
      router.refresh()
    } catch {
      setErro('Sem conexão com o servidor.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main style={{ maxWidth: 420, margin: '12vh auto', padding: '0 20px' }}>
      <form className="card" onSubmit={entrar}>
        <h3>Entrar no Meu Financeiro</h3>
        <p className="mut sm">Cole o token de um app (gerado com <code>npm run token:create -- nome</code>). Ele fica só neste navegador.</p>
        <label className="stk" style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600 }}>
          Token
          <input type="password" autoComplete="off" autoFocus value={token} onChange={(e) => setToken(e.target.value)} placeholder="fin_…" aria-invalid={!!erro} />
        </label>
        {erro && <p role="alert" className="neg sm" style={{ marginTop: 10 }}>{erro}</p>}
        <div style={{ marginTop: 14 }}>
          <button className="b" type="submit" disabled={!token.trim() || enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        </div>
      </form>
    </main>
  )
}
