'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDownCircle, ArrowRight, ArrowUpCircle, PiggyBank, Plus } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import { useFinance } from '@/lib/finance/store'
import { expensesByCategory, lastMonthsComparison } from '@/lib/finance/selectors'
import { longMonth, monthKey, parseISODate, toISODate } from '@/lib/finance/format'
import { Button } from '@/components/ui/button'
import { Field, PageHeader, Panel, PanelHeader, Segmented, TextInput } from '../primitives'
import { StatCard, TransactionRow } from '../shared'
import { CategoryDonut, IncomeExpenseBars } from '../charts'

type PeriodMode = 'month' | 'range'

interface DashboardData {
  openingBalance: number
  accountCount: number
}

function getMonthRange(month: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month)
  if (!match) return null

  const year = Number(match[1])
  const monthNumber = Number(match[2])
  const lastDay = new Date(year, monthNumber, 0).getDate()
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function DashboardView() {
  const { user, setView, today, transactions, transactionsLoading, transactionsError } = useFinance()
  const [data, setData] = useState<DashboardData>({ openingBalance: 0, accountCount: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month')
  const [selectedMonth, setSelectedMonth] = useState(() => monthKey(today))
  const [startDate, setStartDate] = useState(() => `${monthKey(today)}-01`)
  const [endDate, setEndDate] = useState(() => toISODate(today))
  const supabase = useMemo(() => getSupabaseClient(), [])

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      setLoading(true)
      setLoadError('')

      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError
        const userId = sessionData.session?.user.id
        if (!userId) throw new Error('Não há uma sessão autenticada.')

        const { data: accounts, error: accountError } = await supabase
          .from('conta_bancaria')
          .select('saldo_inicial')
          .eq('user_id', userId)
        if (accountError) throw accountError

        const openingBalance = (accounts ?? []).reduce((total, account) => {
          const balance = Number(account.saldo_inicial ?? 0)
          if (!Number.isFinite(balance)) {
            throw new Error('A tabela conta_bancaria contém um saldo inicial inválido.')
          }
          return total + balance
        }, 0)

        if (active) {
          setData({ openingBalance, accountCount: accounts?.length ?? 0 })
        }
      } catch (error) {
        console.error('Falha ao carregar os dados do Dashboard:', error)
        if (active) setLoadError('Não foi possível carregar seus dados financeiros. Tente novamente mais tarde.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadDashboard()
    return () => {
      active = false
    }
  }, [supabase])

  const selectedRange = useMemo(() => {
    if (periodMode === 'month') {
      const monthRange = getMonthRange(selectedMonth)
      return monthRange
        ? { ...monthRange, error: '' }
        : { start: '', end: '', error: 'Selecione um mês válido.' }
    }
    if (!startDate || !endDate) {
      return { start: '', end: '', error: 'Selecione a data inicial e a data final.' }
    }
    if (startDate > endDate) {
      return { start: '', end: '', error: 'A data inicial deve ser anterior ou igual à data final.' }
    }
    return { start: startDate, end: endDate, error: '' }
  }, [periodMode, selectedMonth, startDate, endDate])

  const filteredTransactions = useMemo(() => {
    if (selectedRange.error) return []
    return transactions.filter(
      (transaction) =>
        transaction.date >= selectedRange.start && transaction.date <= selectedRange.end,
    )
  }, [transactions, selectedRange])

  const { income, expense } = useMemo(
    () =>
      filteredTransactions.reduce(
        (totals, transaction) => {
          if (transaction.type === 'receita') totals.income += transaction.amount
          else totals.expense += transaction.amount
          return totals
        },
        { income: 0, expense: 0 },
      ),
    [filteredTransactions],
  )
  const balance = data.openingBalance + income - expense
  const categories = useMemo(
    () => expensesByCategory(transactions, selectedRange.start, selectedRange.end),
    [transactions, selectedRange],
  )
  const referenceMonth =
    periodMode === 'month' ? selectedMonth : (endDate || startDate).slice(0, 7)
  const referenceDate = getMonthRange(referenceMonth) ? parseISODate(`${referenceMonth}-01`) : today
  const comparison = useMemo(
    () => lastMonthsComparison(transactions, referenceDate),
    [transactions, referenceDate],
  )
  const recent = filteredTransactions.slice(0, 6)
  const firstName = user?.name.split(' ')[0] ?? ''
  const dashboardError = loadError || transactionsError || selectedRange.error

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={longMonth(referenceDate)}
        title={`Olá, ${firstName}`}
        description="Aqui está a visão equilibrada das suas finanças no período selecionado."
        action={
          <Button onClick={() => setView('lancamentos')} className="h-10 rounded-xl px-4">
            <Plus className="size-4" aria-hidden="true" />
            Novo lançamento
          </Button>
        }
      />

      <Panel className="p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-end">
          <Segmented
            size="sm"
            label="Modo do período"
            value={periodMode}
            onChange={setPeriodMode}
            options={[
              { value: 'month', label: 'Por mês' },
              { value: 'range', label: 'Entre datas' },
            ]}
          />
          {periodMode === 'month' ? (
            <Field label="Mês de referência" htmlFor="dashboard-month" className="md:max-w-xs">
              <TextInput
                id="dashboard-month"
                type="month"
                value={selectedMonth}
                onChange={(event) => setSelectedMonth(event.target.value)}
              />
            </Field>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Data inicial" htmlFor="dashboard-start-date">
                <TextInput
                  id="dashboard-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </Field>
              <Field label="Data final" htmlFor="dashboard-end-date">
                <TextInput
                  id="dashboard-end-date"
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </Field>
            </div>
          )}
        </div>
        {selectedRange.error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {selectedRange.error}
          </p>
        )}
      </Panel>

      {loading || transactionsLoading ? (
        <Panel>
          <p role="status" className="p-8 text-center text-sm text-muted-foreground">
            Carregando seus dados financeiros…
          </p>
        </Panel>
      ) : dashboardError ? (
        <Panel>
          <p role="alert" className="p-8 text-center text-sm text-destructive">
            {dashboardError}
          </p>
        </Panel>
      ) : (
        <>
          {(!recent.length || !data.accountCount) && (
            <Panel>
              <div className="flex flex-col gap-2 p-5 text-sm text-muted-foreground">
                {!data.accountCount && <p>Você ainda não cadastrou uma conta bancária.</p>}
                {!recent.length && <p>Nenhum lançamento encontrado no período selecionado.</p>}
              </div>
            </Panel>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <StatCard label="Saldo Total" value={balance} icon={PiggyBank} highlight />
            <StatCard label="Receitas" value={income} icon={ArrowUpCircle} />
            <StatCard label="Despesas" value={expense} icon={ArrowDownCircle} />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.1fr_1fr]">
            <Panel>
              <PanelHeader title="Gastos por categoria" description="Distribuição das despesas no período selecionado" />
              <div className="p-6">
                <CategoryDonut data={categories} />
              </div>
            </Panel>
            <Panel>
              <PanelHeader
                title="Receitas vs. Custos"
                description="Comparativo dos últimos 6 meses"
                action={
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-chart-1" aria-hidden="true" />
                      Receitas
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-[oklch(0.86_0.008_250)]" aria-hidden="true" />
                      Custos
                    </span>
                  </div>
                }
              />
              <div className="px-4 pb-5 pt-6">
                <IncomeExpenseBars data={comparison} />
              </div>
            </Panel>
          </div>

          <Panel>
            <PanelHeader
              title="Lançamentos recentes"
              description="Movimentações dentro do período selecionado"
              action={
                <button
                  type="button"
                  onClick={() => setView('lancamentos')}
                  className="group flex items-center gap-1 text-sm font-medium text-primary"
                >
                  Ver todos
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              }
            />
            <ul className="grid grid-cols-1 gap-x-6 p-3 md:grid-cols-2">
              {recent.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} />
              ))}
              {!recent.length && (
                <li className="col-span-full py-10 text-center text-sm text-muted-foreground">
                  Nenhum lançamento cadastrado ainda.
                </li>
              )}
            </ul>
          </Panel>
        </>
      )}
    </div>
  )
}
