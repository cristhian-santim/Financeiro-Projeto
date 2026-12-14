'use client'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'

function Inner() {
  const p = useSearchParams()
  const novo = p.get('novo')
  return <TransactionsScreen initialQuery={p.get('q') ?? ''} openNew={novo === 'D' || novo === 'R' ? novo : undefined} />
}

export default function LancamentosPage() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  )
}
