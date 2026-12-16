// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { NAV, HELP, sectionOf, subtabsOf, pageMeta } from '@/ui/shell/nav'
import { Sidebar } from '@/ui/shell/Sidebar'
import { ToastProvider, useToast } from '@/ui/shell/Toast'

afterEach(cleanup)

describe('nav (mesmos grupos e rótulos do navHtml do app antigo)', () => {
  test('grupos e itens', () => {
    expect(NAV.map((g) => [g.group, g.items.map((i) => i.label)])).toEqual([
      [null, ['Início']],
      ['Dia a dia', ['Lançamentos', 'Resumo do mês', 'Agenda', 'Cartão']],
      ['Visão geral', ['Gráficos', 'Pessoas e dívidas']],
      ['Organização', ['Ajustes', 'Configurações']],
    ])
    expect(HELP.label).toBe('Ajuda e atalhos')
  })
  test.each([
    ['/inicio', 'home'], ['/lancamentos', 'diario'], ['/mes', 'mes'], ['/agenda', 'agenda'], ['/cartao', 'cartao'],
    ['/painel', 'painel'], ['/analise', 'painel'], ['/a-receber', 'receber'], ['/emprestimo', 'receber'],
    ['/categorias', 'cats'], ['/revisao', 'cats'], ['/conciliacao', 'cats'], ['/dados', 'cats'], ['/ajuda', 'cats'], ['/configuracoes', 'conf'],
  ])('%s fica na seção %s', (path, sec) => expect(sectionOf(path)).toBe(sec))
  test('caminho desconhecido não marca nada; subcaminho e barra final contam', () => {
    expect(sectionOf('/x')).toBeNull()
    expect(sectionOf('/lancamentos/')).toBe('diario')
    expect(sectionOf('/agenda/feriados')).toBe('agenda')
  })
})

describe('cabeçalho e sub-abas de cada tela (pageHead/subtabs do app antigo)', () => {
  test('título e subtítulo por rota', () => {
    expect(pageMeta('/lancamentos')).toEqual(['Lançamentos', 'Tudo o que entrou e saiu. Clique em uma linha para editar'])
    expect(pageMeta('/analise')).toEqual(['Gráficos', 'Evolução do ano e para onde o dinheiro vai'])
    expect(pageMeta('/emprestimo')?.[0]).toBe('Pessoas e dívidas')
    expect(pageMeta('/revisao')?.[0]).toBe('Ajustes')
    expect(pageMeta('/configuracoes')?.[0]).toBe('Configurações')
    expect(pageMeta('/x')).toBeNull()
  })
  test('grupos de sub-abas: gráficos, pessoas e dívidas, ajustes', () => {
    expect(subtabsOf('/analise')).toEqual([{ label: 'Visão do ano', href: '/painel' }, { label: 'Categorias mês a mês', href: '/analise' }])
    expect(subtabsOf('/emprestimo')?.map((t) => t.label)).toEqual(['Reembolsos e devedores', 'Empréstimos que eu devo'])
    expect(subtabsOf('/dados/')?.map((t) => t.href)).toEqual(['/categorias', '/revisao', '/conciliacao', '/dados', '/ajuda'])
    expect(subtabsOf('/inicio')).toBeNull()
    expect(subtabsOf('/agenda')).toBeNull()
  })
})

describe('Sidebar', () => {
  test('mostra os rótulos, marca o item ativo e leva para a rota certa', () => {
    render(<Sidebar pathname="/agenda" />)
    expect(screen.getByText('Dia a dia')).toBeTruthy()
    const agenda = screen.getByRole('link', { name: /Agenda/ })
    expect(agenda.className).toContain('on')
    expect(agenda.getAttribute('href')).toBe('/agenda')
    expect(screen.getByRole('link', { name: /Cartão/ }).className).not.toContain('on')
    expect(screen.getByRole('link', { name: /Ajuda e atalhos/ }).getAttribute('href')).toBe('/ajuda')
  })
  test('na Ajuda acendem o botão de Ajuda e a seção Ajustes (SEC do app antigo)', () => {
    render(<Sidebar pathname="/ajuda" />)
    expect(screen.getByRole('link', { name: /Ajuda e atalhos/ }).className).toContain('on')
    expect(screen.getByRole('link', { name: /Ajustes/ }).className).toContain('on') // seção cats, como SEC no legado
  })
  test('selos de contagem só aparecem quando maiores que zero', () => {
    render(<Sidebar pathname="/inicio" badges={{ agenda: 3, cats: 0 }} />)
    expect(screen.getByRole('link', { name: /Agenda/ }).textContent).toContain('3')
    expect(screen.getByRole('link', { name: /Ajustes/ }).querySelector('.ct')).toBeNull()
  })
  test('clicar num item avisa o shell (fechar o menu no celular)', () => {
    const onNavigate = vi.fn()
    render(<Sidebar pathname="/inicio" onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole('link', { name: /Cartão/ }))
    expect(onNavigate).toHaveBeenCalled()
  })
})

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const Probe = ({ undo }: { undo?: () => void }) => {
    const { toast } = useToast()
    return <button onClick={() => toast('Salvo.', undo)}>go</button>
  }
  test('mostra a mensagem e some sozinha em 3,4 s', () => {
    render(<ToastProvider><Probe /></ToastProvider>)
    fireEvent.click(screen.getByText('go'))
    expect(screen.getByText('Salvo.')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(3500) })
    expect(screen.queryByText('Salvo.')).toBeNull()
  })
  test('com desfazer dura 8 s; o botão chama a função e fecha', () => {
    const undo = vi.fn()
    render(<ToastProvider><Probe undo={undo} /></ToastProvider>)
    fireEvent.click(screen.getByText('go'))
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByText('Salvo.')).toBeTruthy()
    fireEvent.click(screen.getByText('Desfazer'))
    expect(undo).toHaveBeenCalledOnce()
    expect(screen.queryByText('Salvo.')).toBeNull()
  })
  test('uma mensagem nova substitui a anterior e reinicia o tempo', () => {
    render(<ToastProvider><Probe /></ToastProvider>)
    fireEvent.click(screen.getByText('go'))
    act(() => { vi.advanceTimersByTime(3000) })
    fireEvent.click(screen.getByText('go'))
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.getByText('Salvo.')).toBeTruthy()
  })
  test('useToast fora do provider não quebra (no-op)', () => {
    render(<Probe />)
    expect(() => fireEvent.click(screen.getByText('go'))).not.toThrow()
  })
})
