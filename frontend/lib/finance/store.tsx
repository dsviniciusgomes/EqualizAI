'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { buildSeed } from './seed'
import { createLancamento, updateLancamento } from '@/services/backend-api'
import {
  loadBankAccountSummary,
  loadFavorecidosForUser,
  loadTransactionsForUser,
  deleteTransactionById,
} from '@/services/finance-data'
import { loadProfileApproval, signOutFromSupabase, subscribeToAuthChanges } from '@/services/auth'
import type {
  BankAccountSummary,
  CreditCard,
  Favorecido,
  FutureEntry,
  InstallmentPurchase,
  NewTransaction,
  Transaction,
  UserProfile,
} from '@/types/finance'

export type ViewId = 'dashboard' | 'lancamentos' | 'categorias' | 'favorecidos' | 'perfil'

interface FinanceState {
  today: Date
  user: UserProfile | null
  favorecidos: Favorecido[]
  favorecidosLoading: boolean
  favorecidosError: string
  view: ViewId
  transactions: Transaction[]
  bankAccountSummary: BankAccountSummary
  bankAccountSummaryError: string
  futures: FutureEntry[]
  cards: CreditCard[]
  installments: InstallmentPurchase[]
  authReady: boolean
  authError: string
  transactionsLoading: boolean
  transactionsError: string
  setView: (view: ViewId) => void
  refreshFavorecidos: () => Promise<void>
  refreshFinancialData: () => Promise<void>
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

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message
  }
  return fallback
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [today] = useState(() => new Date())
  const [seed] = useState(() => buildSeed(today))
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authenticatedUserId, setAuthenticatedUserId] = useState('')
  const authenticatedUserIdRef = useRef('')
  const [favorecidos, setFavorecidos] = useState<Favorecido[]>([])
  const [favorecidosLoading, setFavorecidosLoading] = useState(false)
  const [favorecidosError, setFavorecidosError] = useState('')
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')
  const [transactionsLoading, setTransactionsLoading] = useState(false)
  const [transactionsError, setTransactionsError] = useState('')
  const [view, setView] = useState<ViewId>('dashboard')
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [bankAccountSummary, setBankAccountSummary] = useState<BankAccountSummary>({
    openingBalance: 0,
    accountCount: 0,
  })
  const [bankAccountSummaryError, setBankAccountSummaryError] = useState('')

  const acceptSession = useCallback((session: Session, resetView: boolean) => {
    const email = session.user.email ?? ''
    const name = session.user.user_metadata.full_name ?? session.user.user_metadata.name
    authenticatedUserIdRef.current = session.user.id
    setAuthenticatedUserId(session.user.id)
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
          authenticatedUserIdRef.current = ''
          setAuthenticatedUserId('')
          setTransactions([])
          setBankAccountSummary({ openingBalance: 0, accountCount: 0 })
          setBankAccountSummaryError('')
          setFavorecidos([])
          setFavorecidosLoading(false)
          setFavorecidosError('')
          setTransactionsLoading(false)
          setTransactionsError('')
          setAuthReady(true)
          return
        }

        setAuthReady(false)
        setUser(null)
        authenticatedUserIdRef.current = ''
        setAuthenticatedUserId('')
        setTransactions([])
        setBankAccountSummary({ openingBalance: 0, accountCount: 0 })
        setBankAccountSummaryError('')
        setFavorecidos([])
        setFavorecidosLoading(true)
        setFavorecidosError('')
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

                const [transactionsResult, favorecidosResult, bankSummaryResult] =
                  await Promise.allSettled([
                    loadTransactionsForUser(session.user.id),
                    loadFavorecidosForUser(session.user.id),
                    loadBankAccountSummary(),
                  ])
                const loadedTransactions: Transaction[] =
                  transactionsResult.status === 'fulfilled' ? transactionsResult.value : []
                const loadedFavorecidos: Favorecido[] =
                  favorecidosResult.status === 'fulfilled' ? favorecidosResult.value : []
                const bankSummary =
                  bankSummaryResult.status === 'fulfilled'
                    ? bankSummaryResult.value
                    : { openingBalance: 0, accountCount: 0 }
                const loadError =
                  transactionsResult.status === 'rejected'
                    ? 'Não foi possível carregar seus lançamentos. Tente novamente mais tarde.'
                    : ''
                const favError =
                  favorecidosResult.status === 'rejected'
                    ? errorMessage(favorecidosResult.reason, 'Não foi possível carregar seus favorecidos.')
                    : ''
                if (transactionsResult.status === 'rejected') {
                  console.error('Falha ao carregar os lançamentos:', transactionsResult.reason)
                }
                if (favorecidosResult.status === 'rejected') {
                  console.error('Falha ao carregar favorecidos:', favorecidosResult.reason)
                }
                if (bankSummaryResult.status === 'rejected') {
                  console.error('Falha ao carregar contas bancárias:', bankSummaryResult.reason)
                }

                if (!active || checkId !== sessionCheck) return
                acceptSession(session, event === 'SIGNED_IN')
                setTransactions(loadedTransactions)
                setTransactionsError(loadError)
                setBankAccountSummary(bankSummary)
                setBankAccountSummaryError(
                  bankSummaryResult.status === 'rejected'
                    ? 'Não foi possível carregar o resumo das contas bancárias.'
                    : '',
                )
                setFavorecidos(loadedFavorecidos)
                setFavorecidosError(favError)
                setFavorecidosLoading(false)
                setTransactionsLoading(false)
                setAuthReady(true)
                return
              }
            } catch {
              denialMessage = 'Não foi possível verificar a aprovação da sua conta.'
            }

            if (!active || checkId !== sessionCheck) return
            authenticatedUserIdRef.current = ''
            setAuthenticatedUserId('')
            setFavorecidos([])
            setFavorecidosLoading(false)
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

  const refreshFavorecidos = useCallback(async () => {
    if (!authenticatedUserId) {
      const error = new Error('Sua sessão expirou. Entre novamente para carregar os favorecidos.')
      setFavorecidosError(error.message)
      throw error
    }

    setFavorecidosLoading(true)
    setFavorecidosError('')
    try {
      const loaded = await loadFavorecidosForUser(authenticatedUserId)
      if (authenticatedUserIdRef.current !== authenticatedUserId) return
      setFavorecidos(loaded)
      const availableIds = new Set(loaded.map((favorecido) => favorecido.id))
      setTransactions((current) =>
        current.map((transaction) =>
          transaction.favorecidoId != null && !availableIds.has(transaction.favorecidoId)
            ? { ...transaction, favorecidoId: null }
            : transaction,
        ),
      )
    } catch (error) {
      if (authenticatedUserIdRef.current !== authenticatedUserId) return
      console.error('Falha ao atualizar favorecidos:', error)
      setFavorecidosError(errorMessage(error, 'Não foi possível carregar seus favorecidos.'))
      throw error
    } finally {
      if (authenticatedUserIdRef.current === authenticatedUserId) setFavorecidosLoading(false)
    }
  }, [authenticatedUserId])

  const refreshFinancialData = useCallback(async () => {
    const userId = authenticatedUserIdRef.current
    if (!userId) {
      throw new Error('Sua sessão expirou. Entre novamente para atualizar seus dados financeiros.')
    }

    setTransactionsLoading(true)
    setTransactionsError('')
    setBankAccountSummaryError('')
    try {
      const [loadedTransactions, summary] = await Promise.all([
        loadTransactionsForUser(userId),
        loadBankAccountSummary(),
      ])
      if (authenticatedUserIdRef.current !== userId) return
      setTransactions(loadedTransactions)
      setBankAccountSummary(summary)
    } catch (error) {
      if (authenticatedUserIdRef.current === userId) {
        const message = errorMessage(error, 'Não foi possível atualizar seus dados financeiros.')
        setTransactionsError(message)
        setBankAccountSummaryError(message)
      }
      throw error
    } finally {
      if (authenticatedUserIdRef.current === userId) setTransactionsLoading(false)
    }
  }, [])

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
      favorecidos,
      favorecidosLoading,
      favorecidosError,
      view,
      transactions,
      bankAccountSummary,
      bankAccountSummaryError,
      futures: seed.futures,
      cards: seed.cards,
      installments: seed.installments,
      authReady,
      authError,
      transactionsLoading,
      transactionsError,
      setView,
      refreshFavorecidos,
      refreshFinancialData,
      signOut,
      updateUser,
      addTransaction,
      updateTransaction,
      removeTransaction,
    }),
    [
      today,
      user,
      favorecidos,
      favorecidosLoading,
      favorecidosError,
      view,
      transactions,
      bankAccountSummary,
      bankAccountSummaryError,
      seed,
      authReady,
      authError,
      transactionsLoading,
      transactionsError,
      signOut,
      refreshFavorecidos,
      refreshFinancialData,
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
