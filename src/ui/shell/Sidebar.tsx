import Link from 'next/link'
import { HELP, NAV, sectionOf } from './nav'
import { Icon } from './Icon'

type Props = {
  pathname: string
  /** Contagem por chave de seção (ex.: `agenda` = vencimentos atrasados, `cats` = lançamentos com devolução). */
  badges?: Record<string, number>
  open?: boolean
  onNavigate?: () => void
}

export function Sidebar({ pathname, badges = {}, open = false, onNavigate }: Props) {
  const sec = sectionOf(pathname)
  return (
    <aside id="side" className={open ? 'open' : ''} aria-label="Navegação">
      <div className="brand">
        <div className="logo"><Icon name="chart" /></div>
        <div><b>Meu Financeiro</b><small>Casa e pessoas</small></div>
      </div>
      <nav id="nav">
        {NAV.map((g) => (
          <div key={g.group ?? 'topo'}>
            {g.group && <div className="grp">{g.group}</div>}
            {g.items.map((it) => (
              <Link key={it.key} href={it.href} className={`nb ${sec === it.key ? 'on' : ''}`} onClick={onNavigate}>
                <Icon name={it.icon} />
                <span>{it.label}</span>
                {badges[it.key] > 0 && <span className="ct">{badges[it.key]}</span>}
              </Link>
            ))}
          </div>
        ))}
        <div className="grp">Ajuda</div>
        <Link href={HELP.href} className={`nb ${pathname.startsWith(HELP.href) ? 'on' : ''}`} onClick={onNavigate}>
          <Icon name={HELP.icon} />
          <span>{HELP.label}</span>
        </Link>
      </nav>
    </aside>
  )
}
