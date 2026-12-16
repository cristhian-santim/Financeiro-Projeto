export type IconName = 'home' | 'list' | 'cal' | 'clock' | 'card' | 'chart' | 'people' | 'gear' | 'help' | 'cog'
export type NavItem = { key: string; label: string; icon: IconName; href: string }

/** Grupos e rótulos da barra lateral do app antigo (`NAVG` em `navHtml`). */
export const NAV: { group: string | null; items: NavItem[] }[] = [
  { group: null, items: [{ key: 'home', label: 'Início', icon: 'home', href: '/inicio' }] },
  { group: 'Dia a dia', items: [
    { key: 'diario', label: 'Lançamentos', icon: 'list', href: '/lancamentos' },
    { key: 'mes', label: 'Resumo do mês', icon: 'cal', href: '/mes' },
    { key: 'agenda', label: 'Agenda', icon: 'clock', href: '/agenda' },
    { key: 'cartao', label: 'Cartão', icon: 'card', href: '/cartao' },
  ] },
  { group: 'Visão geral', items: [
    { key: 'painel', label: 'Gráficos', icon: 'chart', href: '/painel' },
    { key: 'receber', label: 'Pessoas e dívidas', icon: 'people', href: '/a-receber' },
  ] },
  { group: 'Organização', items: [
    { key: 'cats', label: 'Ajustes', icon: 'gear', href: '/categorias' },
    { key: 'conf', label: 'Configurações', icon: 'cog', href: '/configuracoes' },
  ] },
]
export const HELP: NavItem = { key: 'ajuda', label: 'Ajuda e atalhos', icon: 'help', href: '/ajuda' }

/** Qual seção da barra lateral acende em cada rota (o `SEC` do app antigo). */
const SECTIONS: [string, string][] = [
  ['/inicio', 'home'], ['/lancamentos', 'diario'], ['/mes', 'mes'], ['/agenda', 'agenda'], ['/cartao', 'cartao'],
  ['/painel', 'painel'], ['/analise', 'painel'], ['/a-receber', 'receber'], ['/emprestimo', 'receber'],
  ['/categorias', 'cats'], ['/revisao', 'cats'], ['/conciliacao', 'cats'], ['/dados', 'cats'], ['/ajuda', 'cats'],
  ['/configuracoes', 'conf'],
]
export function sectionOf(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  return SECTIONS.find(([base]) => p === base || p.startsWith(base + '/'))?.[1] ?? null
}

const norm = (pathname: string) => pathname.replace(/\/+$/, '') || '/'

/** Título e subtítulo de cada tela (`PM`/`pageHead` do app antigo). */
const AJ = ['Ajustes', 'Categorias, revisão, conciliação, dados e ajuda']
const GR = ['Gráficos', 'Evolução do ano e para onde o dinheiro vai']
const PD = ['Pessoas e dívidas', 'Reembolsos, quem me deve e os empréstimos que eu devo']
const META: Record<string, [string, string]> = {
  '/inicio': ['Início', 'Resumo do período e o que precisa da sua atenção'],
  '/lancamentos': ['Lançamentos', 'Tudo o que entrou e saiu. Clique em uma linha para editar'],
  '/mes': ['Resumo do mês', 'Receitas, despesas por categoria e orçamento'],
  '/agenda': ['Agenda', 'Vencimentos e recebimentos, com dias úteis e feriados'],
  '/cartao': ['Cartão de crédito', 'Fatura do mês, parcelas e compras em andamento'],
  '/painel': GR as [string, string], '/analise': GR as [string, string],
  '/a-receber': PD as [string, string], '/emprestimo': PD as [string, string],
  '/categorias': AJ as [string, string], '/revisao': AJ as [string, string], '/conciliacao': AJ as [string, string], '/dados': AJ as [string, string], '/ajuda': AJ as [string, string],
  '/configuracoes': ['Configurações', 'Aparência, tela inicial, cartão e apps conectados'],
}
export const pageMeta = (pathname: string): [string, string] | null => META[norm(pathname)] ?? null

/** Grupos de sub-abas (`GRP`/`subtabs` do app antigo). */
const GROUPS: { label: string; href: string }[][] = [
  [{ label: 'Visão do ano', href: '/painel' }, { label: 'Categorias mês a mês', href: '/analise' }],
  [{ label: 'Reembolsos e devedores', href: '/a-receber' }, { label: 'Empréstimos que eu devo', href: '/emprestimo' }],
  [{ label: 'Categorias', href: '/categorias' }, { label: 'Revisão de status', href: '/revisao' }, { label: 'Conciliação', href: '/conciliacao' }, { label: 'Dados e backup', href: '/dados' }, { label: 'Ajuda e atalhos', href: '/ajuda' }],
]
export const subtabsOf = (pathname: string) => {
  const p = norm(pathname)
  return GROUPS.find((g) => g.some((t) => t.href === p)) ?? null
}
