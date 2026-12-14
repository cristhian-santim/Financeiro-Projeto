// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { writePublicSetting } from '@/server/repo/settings'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { DataScreen } from '@/ui/data/DataScreen'
import { SettingsScreen } from '@/ui/data/SettingsScreen'
import { HelpScreen } from '@/ui/data/HelpScreen'
import { HOME_ROUTES, homeRoute } from '@/ui/data/homeRoutes'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'
import { fakeLegacyHtml } from '../helpers/legacyHtml'

const DAY = 864e5
const NOW = Date.parse(`${TODAY}T12:00:00Z`)
let db: ReturnType<typeof createTestDb>
beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function mount(ui: React.ReactNode) {
  const api = installMockApi({ tx: [], routes: [realRoutes(db)] })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month: 11 }}>{ui}</PeriodProvider></ToastProvider></QueryClientProvider>)
  return { api, qc, ...view }
}
const writes = (api: ReturnType<typeof installMockApi>) => api.calls.filter((c) => c.method !== 'GET')
const setMeta = (v: object) => writePublicSetting(db, 'teste', 'meta', v, () => {})

describe('Dados: backup', () => {
  test('"Baixar backup" salva o JSON do app antigo e grava meta.lastBackup com a rev (If-Match)', async () => {
    const save = vi.fn()
    const { api } = mount(<DataScreen today={TODAY} now={() => NOW} save={save} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar backup (.json)' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const [blob, filename] = save.mock.calls[0]
    expect(filename).toBe('backup-financeiro-2026-12-14.json')
    const j = JSON.parse(await (blob as Blob).text())
    expect(j.tx).toHaveLength(FIXTURE.tx.length)
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0]).toMatchObject({ method: 'PUT', path: '/settings/meta', body: { value: { v2: 1, lastBackup: NOW } } })
    expect(writes(api)[0].ifMatch).toMatch(/^"\d+"$/)
    await waitFor(() => expect(screen.getByTestId('last-backup').textContent).toBe('hoje'))
  })
  test('sem backup nenhum: "nunca" e aviso; com backup de 3 dias: "há 3 dia(s)" e aviso só a partir do lembrete (7 dias)', async () => {
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    expect((await screen.findByTestId('last-backup')).textContent).toBe('nunca')
    expect(screen.getByText(/Você ainda não fez backup/)).toBeTruthy()
    cleanup()
    setMeta({ lastBackup: NOW - 3 * DAY })
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await waitFor(() => expect(screen.getByTestId('last-backup').textContent).toBe('há 3 dia(s)'))
    expect(screen.queryByText(/sem backup|ainda não fez/)).toBeNull()
    cleanup()
    setMeta({ lastBackup: NOW - 9 * DAY })
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    expect(await screen.findByText(/Faz 9 dia\(s\) sem backup/)).toBeTruthy()
  })
  test('lembrete desligado (bkd = 0) não mostra aviso nem com backup antigo', async () => {
    writePublicSetting(db, 'teste', 'cfg', { bkd: 0 }, () => {})
    setMeta({ lastBackup: NOW - 90 * DAY })
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await waitFor(() => expect(screen.getByTestId('last-backup').textContent).toBe('há 90 dia(s)'))
    expect(screen.queryByText(/sem backup/)).toBeNull()
  })
  test('falha ao baixar (API fora) avisa e não grava lastBackup', async () => {
    const save = vi.fn()
    const { api } = mount(<DataScreen today={TODAY} now={() => NOW} save={save} />)
    await screen.findByTestId('last-backup')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'x', message: 'Banco indisponível.' } }), { status: 500 })))
    fireEvent.click(screen.getByRole('button', { name: 'Baixar backup (.json)' }))
    expect(await screen.findByText('Banco indisponível.')).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
    expect(writes(api)).toHaveLength(0)
  })
})

describe('Dados: Excel', () => {
  test('"Baixar Excel" salva o .xlsx da API', async () => {
    const save = vi.fn()
    mount(<DataScreen today={TODAY} now={() => NOW} save={save} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar Excel' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0][1]).toBe('Controle_Financeiro.xlsx')
    const head = new Uint8Array(await (save.mock.calls[0][0] as Blob).arrayBuffer()).slice(0, 2)
    expect(String.fromCharCode(...head)).toBe('PK') // xlsx é um zip
  })
  test('sem lançamentos: mostra a mensagem do servidor e não baixa', async () => {
    db.$client.prepare('delete from transactions').run()
    const save = vi.fn()
    mount(<DataScreen today={TODAY} now={() => NOW} save={save} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar Excel' }))
    expect(await screen.findByText('Ainda não há lançamentos para exportar.')).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
  })
})

describe('Configurações', () => {
  const seg = (name: string) => within(screen.getByRole('group', { name }))
  test('mudar o tema manda PUT /settings/cfg com o resto da configuração e a rev; o botão acende sem recarregar', async () => {
    const { api } = mount(<SettingsScreen />)
    await screen.findByRole('group', { name: 'Tema' })
    expect(seg('Tema').getByRole('button', { name: 'Automático' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(seg('Tema').getByRole('button', { name: 'Escuro' }))
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0]).toMatchObject({ method: 'PUT', path: '/settings/cfg', ifMatch: '"1"', body: { value: { theme: 'dark', acc: '#0d7f5f', bkd: 7, wk0: 1 } } })
    await waitFor(() => expect(seg('Tema').getByRole('button', { name: 'Escuro' }).getAttribute('aria-pressed')).toBe('true'))
  })
  test('duas mudanças seguidas usam a rev nova (sem 409)', async () => {
    const { api } = mount(<SettingsScreen />)
    await screen.findByRole('group', { name: 'Tema' })
    fireEvent.click(seg('Tema').getByRole('button', { name: 'Escuro' }))
    await waitFor(() => expect(seg('Tema').getByRole('button', { name: 'Escuro' }).getAttribute('aria-pressed')).toBe('true'))
    fireEvent.click(seg('Densidade das listas').getByRole('button', { name: 'Compacta' }))
    await waitFor(() => expect(writes(api)).toHaveLength(2))
    expect(writes(api)[1].ifMatch).toBe('"2"')
    expect(writes(api)[1].body.value).toMatchObject({ theme: 'dark', dens: 'compact' })
  })
  test('cor de destaque: um clique na amostra grava acc', async () => {
    const { api } = mount(<SettingsScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Azul' }))
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0].body.value.acc).toBe('#2563eb')
  })
  test('"Restaurar aparência padrão" devolve só tema, cor, menu, fonte, densidade e privacidade', async () => {
    writePublicSetting(db, 'teste', 'cfg', { theme: 'dark', acc: '#2563eb', side: 'light', fs: 'large', dens: 'compact', priv: true, bkd: 30 }, () => {})
    const { api } = mount(<SettingsScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurar aparência padrão' }))
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0].body.value).toMatchObject({ theme: 'auto', acc: '#0d7f5f', side: 'dark', fs: 'normal', dens: 'normal', priv: false, bkd: 30 })
  })
  test('lembrete de backup e primeiro dia da semana', async () => {
    const { api } = mount(<SettingsScreen />)
    fireEvent.change(await screen.findByLabelText('Lembrete de backup'), { target: { value: '14' } })
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0].body.value.bkd).toBe(14)
    fireEvent.click(seg('Primeiro dia da semana').getByRole('button', { name: 'Domingo' }))
    await waitFor(() => expect(writes(api)).toHaveLength(2))
    expect(writes(api)[1].body.value.wk0).toBe(0)
  })
  test('fechamento e vencimento da fatura: PUT /agenda/params', async () => {
    const { api } = mount(<SettingsScreen />)
    const due = await screen.findByLabelText('Dia do vencimento')
    fireEvent.change(due, { target: { value: '12' } })
    fireEvent.blur(due)
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0]).toMatchObject({ method: 'PUT', path: '/agenda/params', body: { due: 12 } })
  })
  test('tela inicial: lista as telas e guarda a escolha em cfg.home', async () => {
    const { api } = mount(<SettingsScreen />)
    const sel = await screen.findByLabelText('Tela inicial')
    expect([...(sel as HTMLSelectElement).options].map((o) => o.value)).toEqual(Object.keys(HOME_ROUTES))
    fireEvent.change(sel, { target: { value: 'agenda' } })
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0].body.value.home).toBe('agenda')
  })
  test('homeRoute: rota da tela inicial escolhida, com /inicio como padrão para valor desconhecido', () => {
    expect(homeRoute('agenda')).toBe('/agenda')
    expect(homeRoute('diario')).toBe('/lancamentos')
    expect(homeRoute(undefined)).toBe('/inicio')
    expect(homeRoute('nao-existe')).toBe('/inicio')
    expect(homeRoute('__proto__')).toBe('/inicio')
  })
})

describe('Configurações: apps e tokens', () => {
  test('criar mostra o valor uma única vez; depois de fechar (ou recarregar) só o nome fica', async () => {
    const { api, unmount } = mount(<SettingsScreen />)
    fireEvent.change(await screen.findByLabelText('Nome do app'), { target: { value: 'Atalho do celular' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar token' }))
    const box = await screen.findByTestId('new-token')
    expect(box.textContent).toMatch(/fin_[\w-]{20,}/)
    expect(screen.getByText(/não será mostrado de novo/)).toBeTruthy()
    const value = box.textContent!.match(/fin_[\w-]+/)![0]
    expect(writes(api)[0]).toMatchObject({ method: 'POST', path: '/tokens', body: { name: 'Atalho do celular' } })
    expect(screen.getAllByText('Atalho do celular').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByTestId('new-token')).toBeNull()
    expect(document.body.textContent).not.toContain(value)
    unmount()
    mount(<SettingsScreen />)
    await screen.findByText('Atalho do celular')
    expect(document.body.textContent).not.toContain(value)
  })
  test('nome vazio avisa; nome repetido mostra a mensagem do servidor', async () => {
    const { api } = mount(<SettingsScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Criar token' }))
    expect(await screen.findByText('Dê um nome ao app.')).toBeTruthy()
    expect(writes(api)).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Nome do app'), { target: { value: 'interface' } }) // já existe (o token desta sessão)
    fireEvent.click(screen.getByRole('button', { name: 'Criar token' }))
    expect(await screen.findByText(/Já existe um token com esse nome/)).toBeTruthy()
  })
  test('revogar: dois cliques; o token vira "revogado" e o botão some; o 1º clique só arma', async () => {
    const { api } = mount(<SettingsScreen />)
    fireEvent.change(await screen.findByLabelText('Nome do app'), { target: { value: 'Planilha' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar token' }))
    await screen.findByTestId('new-token')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    const row = screen.getByText('Planilha').closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: 'Revogar' }))
    expect(writes(api).filter((c) => c.method === 'DELETE')).toHaveLength(0)
    fireEvent.click(within(row).getByRole('button', { name: 'Confirmar revogação' }))
    await waitFor(() => expect(writes(api).filter((c) => c.method === 'DELETE')).toHaveLength(1))
    expect(writes(api).find((c) => c.method === 'DELETE')!.path).toBe('/tokens/Planilha')
    await waitFor(() => expect(within(screen.getByText('Planilha').closest('tr')!).getByText('revogado')).toBeTruthy())
    expect(within(screen.getByText('Planilha').closest('tr')!).queryByRole('button', { name: 'Revogar' })).toBeNull()
  })
})

describe('Ajuda', () => {
  test('atalhos de teclado e o passo a passo, com links para as telas', () => {
    render(<HelpScreen />)
    expect(screen.getByText('Atalhos do teclado')).toBeTruthy()
    expect(screen.getByText('Como faço para…')).toBeTruthy()
    const details = screen.getAllByText(/^(Lançar um gasto|Registrar uma compra parcelada|Fazer backup)/)
    expect(details.length).toBe(3)
    expect(screen.getAllByRole('link', { name: 'Ir para Lançamentos' })[0].getAttribute('href')).toBe('/lancamentos')
    expect(screen.getByRole('link', { name: 'Ir para Cartão' }).getAttribute('href')).toBe('/cartao')
    expect(screen.getByRole('link', { name: 'Ir para Dados e backup' }).getAttribute('href')).toBe('/dados')
  })
  test('a ajuda não promete o que este app não faz (sem IndexedDB nem arquivo local)', () => {
    render(<HelpScreen />)
    expect(document.body.textContent).not.toMatch(/IndexedDB|salvamento automático em arquivo/i)
  })
})

describe('Dados: importar backup', () => {
  const file = (obj: unknown, name = 'backup.json') => new File([typeof obj === 'string' ? obj : JSON.stringify(obj)], name, { type: 'application/json' })
  const choose = (f: File) => fireEvent.change(screen.getByLabelText('Arquivo de backup (.json)'), { target: { files: [f] } })
  const small = () => { const s = JSON.parse(JSON.stringify(FIXTURE)); s.tx = s.tx.slice(0, 2); return s }
  const count = () => (db.$client.prepare('select count(*) c from transactions').get() as { c: number }).c

  test('escolher o arquivo mostra o resumo e só substitui depois de confirmar', async () => {
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    choose(file(small()))
    expect(await screen.findByText(/2 lançamentos/)).toBeTruthy()
    expect(within(screen.getByRole('group', { name: 'Confirmar importação' })).getByText(/substitui todos os dados/i)).toBeTruthy()
    expect(count()).toBe(FIXTURE.tx.length) // ainda nada mudou
    fireEvent.click(screen.getByRole('button', { name: 'Substituir tudo' }))
    await waitFor(() => expect(count()).toBe(2))
    expect(await screen.findByText(/Backup importado/)).toBeTruthy()
  })
  test('cancelar não grava nada', async () => {
    const { api } = mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    choose(file(small()))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('button', { name: 'Substituir tudo' })).toBeNull()
    expect(writes(api)).toHaveLength(0)
    expect(count()).toBe(FIXTURE.tx.length)
  })
  test('arquivo que não é JSON, ou JSON que não é backup: mensagem clara e sem confirmação', async () => {
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    choose(file('isto não é json'))
    expect(await screen.findByText(/não é um arquivo JSON válido/i)).toBeTruthy()
    choose(file({ foo: 1 }))
    expect(await screen.findByText(/não parece um backup/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Substituir tudo' })).toBeNull()
  })
  test('erro do servidor aparece na tela e os dados ficam', async () => {
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    const s = small(); s.tx[0].v = 'abc'
    choose(file(s))
    fireEvent.click(await screen.findByRole('button', { name: 'Substituir tudo' }))
    expect(await screen.findByText(/valor inválido/i)).toBeTruthy()
    expect(count()).toBe(FIXTURE.tx.length)
  })

  test('o próprio Meu-Financeiro.html do app antigo: extrai os dados de dentro e substitui depois de confirmar', async () => {
    mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    const seed = { cats: [{ n: 'Mercado', t: 'D', c: '#111', g: 'Mercado' }], tx: [{ id: 'h1', d: '2026-01-05', s: 'Pão', t: 'D', c: 'Mercado', v: 10.5, pe: 'Casa', fp: '' }], bud: {}, cards: [], dev: [], open: {}, ref: {} }
    choose(file(fakeLegacyHtml(seed), 'Meu-Financeiro.html'))
    const box = await screen.findByRole('group', { name: 'Confirmar importação' })
    expect(within(box).getByText(/app antigo/i)).toBeTruthy()
    expect(count()).toBe(FIXTURE.tx.length)
    fireEvent.click(within(box).getByRole('button', { name: 'Substituir tudo' }))
    await waitFor(() => expect(count()).toBe(1))
    expect(await screen.findByText(/Backup importado/)).toBeTruthy()
  })
  test('HTML que não é o app antigo: avisa antes de enviar', async () => {
    const { api } = mount(<DataScreen today={TODAY} now={() => NOW} save={vi.fn()} />)
    await screen.findByTestId('last-backup')
    choose(file('<html><body>oi</body></html>', 'outro.html'))
    expect(await screen.findByText(/não parece ser o Meu Financeiro antigo/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Substituir tudo' })).toBeNull()
    expect(writes(api)).toHaveLength(0)
  })
})
