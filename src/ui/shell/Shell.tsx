'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { Icon, type IconKey } from './Icon'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { PeriodControls } from '@/ui/period/PeriodControls'
import { PersonFilter } from '@/ui/period/PersonFilter'
import { GlobalShortcuts } from './GlobalShortcuts'
import { pageMeta, sectionOf, subtabsOf } from './nav'

const BOTTOM: { key: string; label: string; icon: IconKey; href: string }[] = [
  { key: 'home', label: 'Início', icon: 'home', href: '/inicio' },
  { key: 'diario', label: 'Lançamentos', icon: 'list', href: '/lancamentos' },
]

export function Shell({ children, badges }: { children: ReactNode; badges?: Record<string, number> }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const sec = sectionOf(pathname)
  const meta = pageMeta(pathname)
  const tabs = subtabsOf(pathname)
  return (
    <>
      <div id="shell">
        <Sidebar pathname={pathname} badges={badges} open={open} onNavigate={() => setOpen(false)} />
        <div id="main">
          <Topbar onMenu={() => setOpen(true)}><PeriodControls /><PersonFilter /></Topbar>
          <div id="bkb" />
          <main id="app">
            {meta && <div className="ph"><div><h2>{meta[0]}</h2><p>{meta[1]}</p></div></div>}
            {tabs && (
              <div className="stabs">
                {tabs.map((t) => <Link key={t.href} href={t.href} className={t.href === pathname.replace(/\/+$/, '') ? 'on' : ''}>{t.label}</Link>)}
              </div>
            )}
            {children}
          </main>
        </div>
      </div>
      <GlobalShortcuts />
      <div id="scrim" className={open ? 'open' : ''} onClick={() => setOpen(false)} />
      <nav id="bnav" aria-label="Atalhos">
        {BOTTOM.map((b) => (
          <Link key={b.key} href={b.href} className={sec === b.key ? 'on' : ''}><Icon name={b.icon} />{b.label}</Link>
        ))}
        <Link href="/lancamentos?novo=D" className="plus" aria-label="Novo lançamento"><Icon name="plus" /></Link>
        <Link href="/agenda" className={sec === 'agenda' ? 'on' : ''}><Icon name="clock" />Agenda</Link>
        <button onClick={() => setOpen(true)}><Icon name="menu" />Menu</button>
      </nav>
    </>
  )
}
