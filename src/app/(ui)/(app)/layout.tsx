import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE, authenticateToken } from '@/server/auth'
import { Shell } from '@/ui/shell/Shell'

// Toda tela do app exige sessão: sem cookie válido (ou com o token revogado) vai para /entrar.
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!authenticateToken(token)) redirect('/entrar')
  return <Shell>{children}</Shell>
}
