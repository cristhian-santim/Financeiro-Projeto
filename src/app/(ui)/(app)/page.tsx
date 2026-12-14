import { redirect } from 'next/navigation'
import { getDb } from '@/server/db'
import { readPublicSetting } from '@/server/repo/settings'
import { homeRoute } from '@/ui/data/homeRoutes'

export const dynamic = 'force-dynamic'

/** A raiz abre a tela inicial escolhida em Configurações (`cfg.home`). */
export default function Home() {
  redirect(homeRoute(readPublicSetting(getDb(), 'cfg').value.home))
}
