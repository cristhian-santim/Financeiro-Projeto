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
