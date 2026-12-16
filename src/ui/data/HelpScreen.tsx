'use client'
import Link from 'next/link'
import type { ReactNode } from 'react'

const HW: { t: string; p: ReactNode; to?: [string, string] }[] = [
  { t: 'Lançar um gasto ou uma receita', p: <>Aperte <b>N</b> ou clique em <b>Novo lançamento</b>. Para o dia a dia, use a linha de lançamento rápido no topo de Lançamentos: descrição, categoria, valor e Enter.</>, to: ['/lancamentos', 'Ir para Lançamentos'] },
  { t: 'Corrigir qualquer lançamento (inclusive os que vieram das planilhas)', p: 'Clique na linha. No painel que abre dá para mudar data, valor, descrição, categoria, pessoa, forma de pagamento, status e observação.', to: ['/lancamentos', 'Ir para Lançamentos'] },
  { t: 'Mudar a categoria de vários de uma vez', p: 'Marque as caixas das linhas, escolha a categoria na barra que aparece e clique em Aplicar. Também dá para mudar pessoa e status em lote.', to: ['/lancamentos', 'Ir para Lançamentos'] },
  { t: 'Excluir e desfazer', p: <>Use a lixeira na linha. Aparece um aviso com <b>Desfazer</b> por alguns segundos.</> },
  { t: 'Marcar como pago ou recebido', p: 'Clique na etiqueta de status da linha para alternar entre pago e pendente. Para pagamento parcial ou outra data, abra o lançamento e mude o status.', to: ['/revisao', 'Ir para Revisão de status'] },
  { t: 'Registrar uma compra parcelada no cartão', p: 'Em Cartão, preencha descrição, valor da parcela (ou o total) e o número de parcelas. Compra até o dia de fechamento entra na fatura do mês; depois dele, na do mês seguinte (os dias ficam em Configurações). As parcelas aparecem sozinhas nos meses seguintes.', to: ['/cartao', 'Ir para Cartão'] },
  { t: 'Pagar a fatura do cartão', p: 'Na Agenda, a fatura aparece como um vencimento só. Use Pagar hoje, Confirmar com data e valor, ou Só uma parte. Pagar a fatura baixa todas as parcelas dela.', to: ['/agenda', 'Ir para Agenda'] },
  { t: 'Cadastrar uma conta fixa com vencimento', p: 'Na Agenda, aba Itens e fatura, clique em Novo item: nome, valor, dia do mês e regra de dia útil. Para algo que acontece uma vez só, clique no dia do calendário e adicione ali.', to: ['/agenda', 'Ir para a Agenda'] },
  { t: 'Controlar reembolsos (Glauco, Fellipe) e dívidas', p: 'Em Pessoas e dívidas, veja o previsto e o recebido de cada pessoa e registre o recebimento. A Visão líquida, nos filtros, cancela os reembolsos e mostra o seu custo real.', to: ['/a-receber', 'Ir para Pessoas e dívidas'] },
  { t: 'Acompanhar os empréstimos que você deve', p: 'Em Pessoas e dívidas › Empréstimos que eu devo: cadastre um ou mais credores (seu pai, um banco, um amigo), cada um com a sua taxa, e acompanhe aportes, pagamentos e a evolução do saldo com e sem juros.', to: ['/emprestimo', 'Ir para Empréstimo'] },
  { t: 'Ver só o que é de uma pessoa', p: 'Em Filtros (canto superior direito), escolha a pessoa. O filtro vale para todas as telas.' },
  { t: 'Fechar um mês', p: 'Em Resumo do mês, clique em Fechar mês. Dá para reabrir quando quiser.', to: ['/mes', 'Ir para o Resumo do mês'] },
  { t: 'Começar um ano novo', p: 'Não precisa fazer nada: use o seletor de ano no topo e lance. O saldo do ano anterior pode virar o saldo de abertura em Gráficos.' },
  { t: 'Fazer backup e guardar os dados', p: 'Em Ajustes › Dados e backup: baixe o backup (.json) e exporte para Excel. Os dados ficam no banco do servidor deste app; o backup é a sua cópia fora dele.', to: ['/dados', 'Ir para Dados e backup'] },
  { t: 'Entender uma divergência', p: 'Em Ajustes › Conciliação ficam as diferenças entre o histórico diário e o valor real de cada item. Você pode aceitar, contar ou descartar.', to: ['/conciliacao', 'Ir para Conciliação'] },
  { t: 'Deixar outro app ler ou lançar dados pela rede local', p: 'Em Configurações › Apps e tokens, crie um token com o nome do app. Ele mostra o valor uma única vez; use-o no cabeçalho Authorization: Bearer. Revogue quando não precisar mais.', to: ['/configuracoes', 'Ir para Configurações'] },
]

/** Ajuda e atalhos (`pAjuda`): atalhos do teclado, como as telas se encaixam e passo a passo. */
export function HelpScreen() {
  return (
    <>
      <div className="g2">
        <div className="card">
          <h3>Atalhos do teclado</h3>
          <table>
            <tbody>
              <tr><td><kbd>N</kbd></td><td>Novo lançamento</td></tr>
              <tr><td><kbd>/</kbd></td><td>Buscar lançamentos</td></tr>
              <tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Mês ou ano anterior e próximo</td></tr>
              <tr><td><kbd>Ctrl</kbd>+<kbd>Enter</kbd></td><td>Salvar no painel de lançamento</td></tr>
              <tr><td><kbd>Esc</kbd></td><td>Fechar painel ou menu</td></tr>
              <tr><td><kbd>?</kbd></td><td>Abrir esta ajuda</td></tr>
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Como as coisas se encaixam</h3>
          <p className="mut" style={{ margin: 0 }}>Você lança uma vez só. Cada lançamento entra na <b>categoria</b>, soma no <b>resumo do mês</b>, nos <b>gráficos</b> e no <b>saldo</b>. Compras no cartão viram parcelas nos meses seguintes e entram na <b>fatura</b> e na <b>agenda</b>. O que veio das planilhas pode ser editado do mesmo jeito que o que você lança agora.</p>
        </div>
      </div>
      <div className="card">
        <h3>Como faço para…</h3>
        {HW.map((h) => (
          <details key={h.t} className="hw">
            <summary>{h.t}</summary>
            <p>{h.p}</p>
            {h.to && <Link className="b s" href={h.to[0]}>{h.to[1]}</Link>}
          </details>
        ))}
      </div>
    </>
  )
}
