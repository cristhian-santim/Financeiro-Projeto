// Gera lançamentos sintéticos em volume para medir desempenho e memória.
//   FINANCEIRO_DATA_DIR=/tmp/fin-grande npm run seed:large -- 200000
// Só grava em uma pasta de dados informada de propósito (nunca na pasta padrão, onde ficam os dados reais).
import type { Db } from '../src/server/db'

const CATS: [string, 'D' | 'R'][] = [
  ['Alimentação', 'D'], ['Moradia', 'D'], ['Transporte', 'D'], ['Saúde', 'D'], ['Lazer', 'D'], ['Estudo', 'D'], ['Cartão', 'D'], ['Internet', 'D'],
  ['Salário V', 'R'], ['Renda Extra', 'R'],
]
const PEOPLE = [null, 'Casa', 'Vitória', 'Glauco']
const PAY = [null, 'Pix', 'Cartão', 'Dinheiro']

/** Insere `n` lançamentos determinísticos entre 2019 e 2026 (em lotes numa transação). Devolve quantos inseriu. */
export function seedLarge(db: Db, n: number, seed = 1): number {
  let x = seed >>> 0 || 1
  const rnd = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]
  const ins = db.$client.prepare(
    `insert into transactions (id, d, s, t, c, v, pe, fp, ps, pv, rev, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  )
  const now = Date.now()
  db.$client.transaction(() => {
    for (let i = 0; i < n; i++) {
      const [c, t] = pick(CATS)
      const y = 2019 + Math.floor(rnd() * 8), m = 1 + Math.floor(rnd() * 12), d = 1 + Math.floor(rnd() * 28)
      const ps = rnd() < 0.9 ? null : pick(['pend', 'part', 'cancel'])
      const v = 100 + Math.floor(rnd() * 500000)
      ins.run(`s${i}`, `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, `Compra ${i}`, t, c, v, pick(PEOPLE), pick(PAY), ps, ps === 'part' ? Math.floor(v / 2) : null, now, now)
    }
  })()
  return n
}

if (process.argv[1]?.endsWith('seed-large.ts')) {
  const dir = process.env.FINANCEIRO_DATA_DIR
  if (!dir) {
    console.error('Defina FINANCEIRO_DATA_DIR para uma pasta de teste (não use a pasta dos dados reais).')
    process.exit(2)
  }
  const { getDb } = await import('../src/server/db')
  const n = Number(process.argv[2] ?? 200000)
  console.log(`${seedLarge(getDb(), n)} lançamentos em ${dir}`)
}
