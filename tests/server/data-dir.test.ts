import { describe, expect, test } from 'vitest'
import { defaultDataDir } from '@/server/db'

describe('pasta de dados padrão (a mesma para o servidor, o token, o import e o backup)', () => {
  test('macOS e Linux: Documents/meu-financeiro-dados dentro da pasta do usuário', () => {
    expect(defaultDataDir('darwin', {}, '/Users/ana')).toBe('/Users/ana/Documents/meu-financeiro-dados')
    expect(defaultDataDir('linux', {}, '/home/ana')).toBe('/home/ana/Documents/meu-financeiro-dados')
  })
  test('Windows: C:\\meu-financeiro-dados, fora do OneDrive, igual para quem sobe pelo .bat ou pelo npm', () => {
    expect(defaultDataDir('win32', {}, 'C:\\Users\\ana')).toBe('C:\\meu-financeiro-dados')
    expect(defaultDataDir('win32', { SystemDrive: 'D:' }, 'C:\\Users\\ana')).toBe('D:\\meu-financeiro-dados')
  })
  test('FINANCEIRO_DATA_DIR sempre vence, com ~ expandido', () => {
    expect(defaultDataDir('win32', { FINANCEIRO_DATA_DIR: 'E:\\dados' }, 'C:\\Users\\ana')).toBe('E:\\dados')
    expect(defaultDataDir('darwin', { FINANCEIRO_DATA_DIR: '~/x' }, '/Users/ana')).toBe('/Users/ana/x')
  })
})
