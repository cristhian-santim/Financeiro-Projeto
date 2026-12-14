import fs from 'node:fs'
import path from 'node:path'
import { createToken } from '@/server/auth'
import type { Db } from '@/server/db'
import type { Route } from './mockApi'

const ROOT = path.resolve('src/app/api/v1')

/** Resolve `/loan/aportes/abc` para o `route.ts` correspondente (pastas fixas antes de `[param]`), como o Next faz. */
function resolve(segments: string[]): { file: string; params: Record<string, string> } | null {
  const walk = (dir: string, i: number, params: Record<string, string>): { file: string; params: Record<string, string> } | null => {
    if (i === segments.length) {
      const f = path.join(dir, 'route.ts')
      return fs.existsSync(f) ? { file: f, params } : null
    }
    const seg = segments[i]
    if (fs.existsSync(path.join(dir, seg)) && fs.statSync(path.join(dir, seg)).isDirectory()) {
      const r = walk(path.join(dir, seg), i + 1, params)
      if (r) return r
    }
    for (const d of fs.readdirSync(dir)) {
      const m = d.match(/^\[(\w+)\]$/)
      if (m && fs.statSync(path.join(dir, d)).isDirectory()) {
        const r = walk(path.join(dir, d), i + 1, { ...params, [m[1]]: decodeURIComponent(seg) })
        if (r) return r
      }
    }
    return null
  }
  return walk(ROOT, 0, {})
}

/** Rotas que entregam cada chamada da interface aos route handlers REAIS (banco em memória), com um token válido. */
const tokens = new WeakMap<Db, string>()
export function realRoutes(db: Db): Route {
  // um token por banco: montar a tela de novo (reload) reaproveita a sessão
  const token = tokens.get(db) ?? createToken(db, 'interface')
  tokens.set(db, token)
  return async ({ path: p, query, body, ifMatch, method }) => {
    const hit = resolve(p.split('/').filter(Boolean))
    if (!hit) return undefined
    const mod = await import(/* @vite-ignore */ hit.file)
    const handler = mod[method]
    if (!handler) return undefined
    const headers: Record<string, string> = { cookie: `fin_session=${encodeURIComponent(token)}` } // como a interface real
    if (ifMatch) headers['if-match'] = ifMatch
    if (body !== undefined) headers['content-type'] = 'application/json'
    const qs = query.toString()
    const req = new Request(`http://localhost:3100/api/v1${p}${qs ? `?${qs}` : ''}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
    const res: Response = await handler(req, { params: Promise.resolve(hit.params) })
    return res
  }
}
