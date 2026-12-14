type Filters = Record<string, unknown>

/** Chaves do TanStack Query por recurso. `all.*` é o prefixo de cada família (para invalidar tudo dela de uma vez). */
export const queryKeys = {
  all: {
    transactions: ['transactions'] as const,
    summary: ['summary'] as const,
    agenda: ['agenda'] as const,
    categories: ['categories'] as const,
    budgets: ['budgets'] as const,
    cards: ['cards'] as const,
    devs: ['devs'] as const,
    loan: ['loan'] as const,
    receivables: ['receivables'] as const,
    settings: ['settings'] as const,
  },
  transactions: (f: Filters) => ['transactions', f] as const,
  summary: (f: Filters) => ['summary', f] as const,
  occurrences: (range: { from?: string; to?: string }) => ['agenda', 'occurrences', range] as const,
  agendaItems: () => ['agenda', 'items'] as const,
  agendaParams: () => ['agenda', 'params'] as const,
  holidays: (year: number) => ['agenda', 'holidays', year] as const,
  categories: () => ['categories'] as const,
  budgets: (ym?: string) => (ym ? (['budgets', ym] as const) : (['budgets'] as const)),
  cards: () => ['cards'] as const,
  devs: () => ['devs'] as const,
  loan: () => ['loan'] as const,
  receivables: (ym?: string) => (ym ? (['receivables', ym] as const) : (['receivables'] as const)),
  settings: (key: string) => ['settings', key] as const,
}
