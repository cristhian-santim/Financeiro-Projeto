'use client'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'

function Inner() {
  const p = useSearchParams()
  const novo = p.get('novo')
  const t = p.get('t')
  return <TransactionsScreen initialQuery={p.get('q') ?? ''} initialCategory={p.get('cat') ?? ''} initialType={t === 'D' || t === 'R' ? t : ''} openNew={novo === 'D' || novo === 'R' ? novo : undefined} />
}

export default function LancamentosPage() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  )
}
