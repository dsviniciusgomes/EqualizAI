'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search, X } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import { loadEntryOptions, type EntryOptions } from '@/lib/finance/entry-options'
import {
  PAYMENT_METHODS,
  type Category,
  type NewTransaction,
  type PaymentMethod,
  type Transaction,
  type TxType,
} from '@/lib/finance/types'
import { Button } from '@/components/ui/button'
import { Field, PageHeader, Panel, PanelHeader, Segmented, SelectInput, TextInput } from '../primitives'
import { TransactionRow } from '../shared'
import { ManualEntryForm } from '../manual-entry-form'
import { AiEntryChat } from '../ai-entry-chat'

type Filter = 'todos' | 'receita' | 'despesa'

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

function EditTransactionDialog({
  transaction,
  onClose,
  onSaved,
}: {
  transaction: Transaction
  onClose: () => void
  onSaved: (id: string, updated: NewTransaction) => Promise<void>
}) {
  const [type, setType] = useState<TxType>(transaction.type)
  const [description, setDescription] = useState(transaction.description)
  const [amount, setAmount] = useState(transaction.amount.toFixed(2).replace('.', ','))
  const [date, setDate] = useState(transaction.date)
  const [categoryId, setCategoryId] = useState(
    transaction.categoriaId === undefined ? '' : String(transaction.categoriaId),
  )
  const [payment, setPayment] = useState<PaymentMethod>(transaction.payment)
  const [options, setOptions] = useState<EntryOptions>({ categories: [], paymentMethodIds: {} })
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsError, setOptionsError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const matchingCategories = useMemo(
    () => options.categories.filter((category) => category.type === categoryTypeForTransaction(type)),
    [options.categories, type],
  )
  const availablePaymentMethods = useMemo(
    () => PAYMENT_METHODS.filter((method) => options.paymentMethodIds[method] !== undefined),
    [options.paymentMethodIds],
  )

  useEffect(() => {
    let active = true
    void loadEntryOptions()
      .then((loaded) => {
        if (active) setOptions(loaded)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setOptionsError(
            loadError instanceof Error ? loadError.message : 'Não foi possível carregar as opções do lançamento.',
          )
        }
      })
      .finally(() => {
        if (active) setOptionsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (optionsLoading) return
    if (!matchingCategories.some((category) => String(category.id) === categoryId)) {
      const currentCategory = matchingCategories.find((category) => category.name === transaction.category)
      setCategoryId(String((currentCategory ?? matchingCategories[0])?.id ?? ''))
    }
  }, [categoryId, matchingCategories, optionsLoading, transaction.category])

  useEffect(() => {
    if (optionsLoading || availablePaymentMethods.includes(payment)) return
    if (availablePaymentMethods[0]) setPayment(availablePaymentMethods[0])
  }, [availablePaymentMethods, optionsLoading, payment])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, saving])

  function changeType(nextType: TxType) {
    setType(nextType)
    const nextCategory = options.categories.find(
      (category) => category.type === categoryTypeForTransaction(nextType),
    )
    setCategoryId(nextCategory ? String(nextCategory.id) : '')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const normalizedAmount = amount.trim().includes(',')
      ? amount.trim().replace(/\./g, '').replace(',', '.')
      : amount.trim()
    const value = Number(normalizedAmount)
    if (!description.trim()) return setError('Informe uma descrição.')
    if (!Number.isFinite(value) || value <= 0) return setError('Informe um valor maior que zero.')
    if (!date) return setError('Informe a data.')

    const selectedCategory = matchingCategories.find((category) => String(category.id) === categoryId)
    if (!selectedCategory) return setError('Selecione uma categoria válida para este tipo de lançamento.')

    const paymentMethodId = options.paymentMethodIds[payment]
    if (paymentMethodId === undefined) return setError('Selecione uma forma de pagamento disponível.')

    setError('')
    setSaving(true)
    try {
      await onSaved(transaction.id, {
        description: description.trim(),
        amount: Math.round(value * 100) / 100,
        date,
        category: selectedCategory.name,
        categoriaId: selectedCategory.id,
        type,
        payment,
        paymentMethodId,
        source: transaction.source,
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível atualizar o lançamento.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-transaction-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border/70 bg-card shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <h2 id="edit-transaction-title" className="text-[15px] font-semibold tracking-tight">
              Editar lançamento
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Atualize os dados da movimentação.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar edição"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-5 p-6" noValidate>
          <Segmented
            label="Tipo de lançamento"
            value={type}
            onChange={changeType}
            options={[
              { value: 'despesa', label: 'Despesa' },
              { value: 'receita', label: 'Receita' },
            ]}
          />
          <Field label="Descrição" htmlFor="edit-tx-description">
            <TextInput
              id="edit-tx-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={saving}
            />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Valor (R$)" htmlFor="edit-tx-amount">
              <TextInput
                id="edit-tx-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="0,00"
                className="tabular"
                disabled={saving}
              />
            </Field>
            <Field label="Data" htmlFor="edit-tx-date">
              <TextInput
                id="edit-tx-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                disabled={saving}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Categoria" htmlFor="edit-tx-category">
              <SelectInput
                id="edit-tx-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                disabled={saving || optionsLoading || !!optionsError || !matchingCategories.length}
              >
                {matchingCategories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Forma de pagamento" htmlFor="edit-tx-payment">
              <SelectInput
                id="edit-tx-payment"
                value={payment}
                onChange={(event) => setPayment(event.target.value as PaymentMethod)}
                disabled={saving || optionsLoading || !!optionsError || !availablePaymentMethods.length}
              >
                {availablePaymentMethods.map((method) => (
                  <option key={method} value={method}>{method}</option>
                ))}
              </SelectInput>
            </Field>
          </div>
          {(optionsLoading || optionsError || !matchingCategories.length || !availablePaymentMethods.length) && (
            <p
              role={optionsError ? 'alert' : 'status'}
              className={`text-[13px] ${optionsError ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {optionsLoading
                ? 'Carregando categorias e formas de pagamento…'
                : optionsError
                  ? optionsError
                  : !matchingCategories.length
                    ? `Não há categorias de ${type === 'receita' ? 'receita' : 'despesa'} disponíveis.`
                    : 'Não há formas de pagamento disponíveis.'}
            </p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving} className="rounded-xl">
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || optionsLoading || !!optionsError || !matchingCategories.length || !availablePaymentMethods.length}
              className="rounded-xl"
            >
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}

export function TransactionsView() {
  const {
    transactions,
    updateTransaction,
    removeTransaction,
    transactionsLoading,
    transactionsError,
  } = useFinance()
  const [filter, setFilter] = useState<Filter>('todos')
  const [query, setQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [editSuccess, setEditSuccess] = useState('')

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return transactions
      .filter((t) => filter === 'todos' || t.type === filter)
      .filter((t) => !q || t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 40)
  }, [transactions, filter, query])

  async function handleRemove(id: string) {
    setDeletingId(id)
    setDeleteError('')
    try {
      await removeTransaction(id)
    } catch (error) {
      console.error('Falha ao excluir lançamento:', error)
      const detail = error instanceof Error ? error.message : 'Erro desconhecido.'
      setDeleteError(`Não foi possível apagar o lançamento. Confira as permissões de acesso. ${detail}`)
    } finally {
      setDeletingId(null)
    }
  }

  async function handleUpdate(id: string, transaction: NewTransaction) {
    await updateTransaction(id, transaction)
    setEditingTransaction(null)
    setEditSuccess('Lançamento atualizado.')
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Lançamentos"
        title="Registre suas movimentações"
        description="Preencha manualmente ou descreva em uma frase e deixe a IA organizar tudo para você."
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ManualEntryForm />
        <AiEntryChat />
      </div>

      <Panel>
        <PanelHeader
          title="Histórico"
          description="Todos os lançamentos, do mais recente ao mais antigo"
        />
        <div className="flex flex-col gap-3 px-6 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <label htmlFor="search-tx" className="sr-only">
              Buscar lançamentos
            </label>
            <TextInput
              id="search-tx"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por descrição ou categoria"
              className="h-10 pl-10"
            />
          </div>
          <Segmented
            size="sm"
            label="Filtrar por tipo"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'todos', label: 'Todos' },
              { value: 'receita', label: 'Receitas' },
              { value: 'despesa', label: 'Despesas' },
            ]}
          />
        </div>
        <ul className="flex flex-col p-3">
          {transactionsLoading && (
            <li role="status" className="py-12 text-center text-sm text-muted-foreground">
              Carregando lançamentos…
            </li>
          )}
          {transactionsError && (
            <li role="alert" className="py-6 text-center text-sm text-destructive">
              {transactionsError}
            </li>
          )}
          {deleteError && (
            <li role="alert" className="px-3 py-3 text-sm text-destructive">
              {deleteError}
            </li>
          )}
          {editSuccess && (
            <li role="status" className="px-3 py-3 text-sm text-primary">
              {editSuccess}
            </li>
          )}
          {!transactionsLoading && !transactionsError && list.map((tx) => (
            <TransactionRow
              key={tx.id}
              tx={tx}
              onEdit={(transaction) => {
                setEditSuccess('')
                setEditingTransaction(transaction)
              }}
              onRemove={(id) => void handleRemove(id)}
              removing={deletingId === tx.id}
            />
          ))}
          {!transactionsLoading && !transactionsError && !list.length && (
            <li className="py-12 text-center text-sm text-muted-foreground">Nenhum lançamento encontrado.</li>
          )}
        </ul>
      </Panel>
      {editingTransaction && (
        <EditTransactionDialog
          key={editingTransaction.id}
          transaction={editingTransaction}
          onClose={() => setEditingTransaction(null)}
          onSaved={handleUpdate}
        />
      )}
    </div>
  )
}
