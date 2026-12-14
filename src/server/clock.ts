/** Hoje (AAAA-MM-DD) no fuso da máquina; `FINANCEIRO_TODAY` fixa a data nos testes. */
export function today(): string {
  if (process.env.FINANCEIRO_TODAY) return process.env.FINANCEIRO_TODAY
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}
