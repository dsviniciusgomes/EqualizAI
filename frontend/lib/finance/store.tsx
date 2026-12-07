'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { buildSeed } from './seed'
import { createLancamento, updateLancamento } from '@/services/backend-api'
import { loadTransactionsForUser, deleteTransactionById } from '@/services/finance-data'
import { loadProfileApproval, signOutFromSupabase, subscribeToAuthChanges } from '@/services/auth'
import type { CreditCard, FutureEntry, InstallmentPurchase, NewTransaction, Transaction, UserProfile } from '@/types/finance'

export type ViewId = 'dashboard' | 'lancamentos' | 'categorias' | 'favorecidos' | 'perfil'

interface FinanceState {
  today: Date
  user: UserProfile | null
  view: ViewId
  transactions: Transaction[]
  futures: FutureEntry[]
  cards: CreditCard[]
  installments: InstallmentPurchase[]
  authReady: boolean
  authError: string
  transactionsLoading: boolean
  transactionsError: string
  setView: (view: ViewId) => void
  signOut: () => Promise<void>
  updateUser: (data: Partial<UserProfile>) => void
  addTransaction: (tx: NewTransaction) => Promise<Transaction>
  updateTransaction: (id: string, tx: NewTransaction) => Promise<void>
  removeTransaction: (id: string) => Promise<void>
}

const FinanceContext = createContext<FinanceState | null>(null)

function nameFromEmail(email: string) {
  const base = email.split('@')[0]?.replace(/[._-]+/g, ' ') ?? 'Usuário'
  return base.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [today] = useState(() => new Date())
  const [seed] = useState(() => buildSeed(today))
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')
  const [transactionsLoading, setTransactionsLoading] = useState(false)
  const [transactionsError, setTransactionsError] = useState('')
  const [view, setView] = useState<ViewId>('dashboard')
  const [transactions, setTransactions] = useState<Transaction[]>([])

  const acceptSession = useCallback((session: Session, resetView: boolean) => {
    const email = session.user.email ?? ''
    const name = session.user.user_metadata.full_name ?? session.user.user_metadata.name
    setUser({
      name: typeof name === 'string' && name.trim() ? name.trim() : nameFromEmail(email),
      email,
      phone: '',
      monthlyIncomeGoal: 10000,
      savingsGoal: 2500,
      monthStartDay: 1,
      notifications: true,
      weeklySummary: true,
      aiAutoCategorize: true,
    })
    if (resetView) setView('dashboard')
    setAuthError('')
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await signOutFromSupabase()
    if (error) setAuthError(error.message)
  }, [])

  useEffect(() => {
    let active = true
    let sessionCheck = 0
    let unsubscribe = () => {}

    try {
      unsubscribe = subscribeToAuthChanges((event, session) => {
        if (!active) return

        const checkId = ++sessionCheck
        if (!session) {
          setUser(null)
          setTransactions([])
          setTransactionsLoading(false)
          setTransactionsError('')
          setAuthReady(true)
          return
        }

        setAuthReady(false)
        setUser(null)
        setTransactions([])
        setTransactionsLoading(true)
        setTransactionsError('')

        window.setTimeout(() => {
          void (async () => {
            let denialMessage = 'Sua conta aguarda aprovação do administrador.'
            try {
              const { data: profile, error } = await loadProfileApproval(session.user.id)

              if (error) {
                if (error.code !== 'PGRST116') {
                  denialMessage = 'Não foi possível verificar a aprovação da sua conta.'
                }
              } else if (profile.status === 'aprovado') {
                if (!active || checkId !== sessionCheck) return

                let loadedTransactions: Transaction[] = []
                let loadError = ''
                try {
                  loadedTransactions = await loadTransactionsForUser(session.user.id)
                } catch (error) {
                  console.error('Falha ao carregar os lançamentos:', error)
                  loadError = 'Não foi possível carregar seus lançamentos. Tente novamente mais tarde.'
                }

                if (!active || checkId !== sessionCheck) return
                acceptSession(session, event === 'SIGNED_IN')
                setTransactions(loadedTransactions)
                setTransactionsError(loadError)
                setTransactionsLoading(false)
                setAuthReady(true)
                return
              }
            } catch {
              denialMessage = 'Não foi possível verificar a aprovação da sua conta.'
            }

            if (!active || checkId !== sessionCheck) return
            setAuthError(denialMessage)
            try {
              const { error } = await signOutFromSupabase()
              if (error) throw error
            } catch (error) {
              const detail = error instanceof Error ? error.message : 'Erro desconhecido.'
              setAuthError(`${denialMessage} Não foi possível encerrar a sessão: ${detail}`)
            } finally {
              if (active && checkId === sessionCheck) setAuthReady(true)
            }
          })()
        }, 0)
      })
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Não foi possível inicializar a autenticação.')
      setAuthReady(true)
    }

    return () => {
      active = false
      sessionCheck += 1
      unsubscribe()
    }
  }, [acceptSession])
  const updateUser = useCallback(
    (data: Partial<UserProfile>) => setUser((prev) => (prev ? { ...prev, ...data } : prev)),
    [],
  )

  const addTransaction = useCallback(async (tx: NewTransaction) => {
    const id = await createLancamento(tx)
    const created = { ...tx, id }
    setTransactions((prev) => [created, ...prev])
    return created
  }, [])

  const updateTransaction = useCallback(async (id: string, tx: NewTransaction) => {
    await updateLancamento(id, tx)
    setTransactions((prev) =>
      prev.map((transaction) => (transaction.id === id ? { ...tx, id } : transaction)),
    )
  }, [])

  const removeTransaction = useCallback(async (id: string) => {
    await deleteTransactionById(id)
    setTransactions((prev) => prev.filter((transaction) => transaction.id !== id))
  }, [])

  const value = useMemo<FinanceState>(
    () => ({
      today,
      user,
      view,
      transactions,
      futures: seed.futures,
      cards: seed.cards,
      installments: seed.installments,
      authReady,
      authError,
      transactionsLoading,
      transactionsError,
      setView,
      signOut,
      updateUser,
      addTransaction,
      updateTransaction,
      removeTransaction,
    }),
    [
      today,
      user,
      view,
      transactions,
      seed,
      authReady,
      authError,
      transactionsLoading,
      transactionsError,
      signOut,
      updateUser,
      addTransaction,
      updateTransaction,
      removeTransaction,
    ],
  )

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
}

export function useFinance() {
  const ctx = useContext(FinanceContext)
  if (!ctx) throw new Error('useFinance deve ser usado dentro de FinanceProvider')
  return ctx
}
