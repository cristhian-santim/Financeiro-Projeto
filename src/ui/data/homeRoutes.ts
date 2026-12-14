/** Telas que podem ser a inicial (`cfg.home`): chave guardada → rota e rótulo. */
export const HOME_ROUTES: Record<string, string> = {
  home: '/inicio', diario: '/lancamentos', mes: '/mes', agenda: '/agenda', cartao: '/cartao', painel: '/painel',
}
export const HOME_LABELS: Record<string, string> = {
  home: 'Início', diario: 'Lançamentos', mes: 'Resumo do mês', agenda: 'Agenda', cartao: 'Cartão', painel: 'Gráficos',
}

/** Rota da tela inicial escolhida; valor ausente ou desconhecido cai em /inicio. */
export const homeRoute = (home: unknown): string =>
  typeof home === 'string' && Object.hasOwn(HOME_ROUTES, home) ? HOME_ROUTES[home] : '/inicio'
