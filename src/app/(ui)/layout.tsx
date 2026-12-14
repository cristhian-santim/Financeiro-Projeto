import '@/ui/theme.css'
import { Providers } from './providers'

export default function UiLayout({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>
}
