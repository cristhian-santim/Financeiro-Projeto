import { DEFAULT_CFG } from '@/domain/config'

/** Configuração da interface (`cfg`): chaves de `DEFAULT_CFG` com os valores salvos por cima. */
export type Cfg = Record<string, unknown>

const hx = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
/** Mistura `a` e `b` (hex #rrggbb) na proporção `t` de `b`. */
export const mixc = (a: string, b: string, t: number): string => {
  const x = hx(a), y = hx(b)
  return '#' + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join('')
}

export const isDark = (theme: string, systemDark: boolean): boolean => theme === 'dark' || (theme !== 'light' && systemDark)

/** Variáveis CSS derivadas da configuração (porta do `applyCfg` do app antigo). */
export function themeVars(c: Cfg, dark: boolean): Record<string, string> {
  const acc = typeof c.acc === 'string' && /^#[0-9a-f]{6}$/i.test(c.acc) ? c.acc : DEFAULT_CFG.acc
  const ac = dark ? mixc(acc, '#ffffff', 0.25) : acc
  const v: Record<string, string> = {
    '--ac': ac,
    '--ac2': mixc(dark ? '#131c18' : '#ffffff', ac, dark ? 0.2 : 0.12),
    '--acd': mixc(acc, '#000000', 0.28),
    '--fs': c.fs === 'large' ? '16px' : '14.5px',
  }
  if (c.side === 'light') {
    Object.assign(v, { '--side': '#ffffff', '--sidetx': '#4b5d54', '--sidehv': 'rgba(15,30,24,.06)', '--sidehc': '#15221c', '--sideon': mixc('#ffffff', ac, 0.14), '--sideoc': ac, '--sidebar': ac, '--sidegp': '#8a9a92', '--sidegp2': '#7b8c83', '--sidebrt': '#15221c', '--sidebd': 'rgba(15,30,24,.1)' })
  } else if (c.side === 'accent') {
    Object.assign(v, { '--side': mixc(acc, '#000000', 0.4), '--sidetx': '#e2eee8', '--sidehv': 'rgba(255,255,255,.1)', '--sidehc': '#fff', '--sideon': 'rgba(255,255,255,.2)', '--sideoc': '#fff', '--sidebar': '#fff', '--sidegp': 'rgba(255,255,255,.55)', '--sidegp2': 'rgba(255,255,255,.65)', '--sidebrt': '#fff', '--sidebd': 'rgba(255,255,255,.12)' })
  } else {
    Object.assign(v, { '--side': mixc('#0a120e', acc, 0.13), '--sidetx': '#b9cbc1', '--sidehv': 'rgba(255,255,255,.07)', '--sidehc': '#fff', '--sideon': 'rgba(255,255,255,.13)', '--sideoc': '#fff', '--sidebar': mixc(acc, '#ffffff', 0.4), '--sidegp': '#6f877b', '--sidegp2': '#86a095', '--sidebrt': '#fff', '--sidebd': 'rgba(255,255,255,.08)' })
  }
  return v
}

/** Aplica tema, cores, fonte, densidade e modo privacidade no documento. */
export function applyConfig(c: Cfg, root: HTMLElement, body: HTMLElement | null, systemDark: boolean): void {
  if (c.theme === 'auto') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', String(c.theme))
  for (const [k, val] of Object.entries(themeVars(c, isDark(String(c.theme), systemDark)))) root.style.setProperty(k, val)
  if (body) {
    body.dataset.dens = String(c.dens)
    body.classList.toggle('priv', !!c.priv)
  }
}
