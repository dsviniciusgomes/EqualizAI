'use client'

import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useFinance } from '@/lib/finance/store'
import { loadEntryOptions } from '@/services/finance-options'
import { PAYMENT_METHODS, type Category, type EntryOptions, type NewTransaction, type PaymentMethod, type Transaction, type TxType } from '@/types/finance'
import { Field, Segmented, SelectInput, TextInput } from './primitives'

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function EditTransactionDialog({
  transaction,
  onClose,
  onSaved,
}: {
  transaction: Transaction
  onClose: () => void
  onSaved: (id: string, updated: NewTransaction) => Promise<void>
}) {
  const { favorecidos, favorecidosLoading, favorecidosError } = useFinance()
  const [type, setType] = useState<TxType>(transaction.type)
  const [description, setDescription] = useState(transaction.description)
  const [amount, setAmount] = useState(transaction.amount.toFixed(2).replace('.', ','))
  const [date, setDate] = useState(transaction.date)
  const [categoryId, setCategoryId] = useState(
    transaction.categoriaId === undefined ? '' : String(transaction.categoriaId),
  )
  const [payment, setPayment] = useState<PaymentMethod>(transaction.payment)
  const [favorecidoId, setFavorecidoId] = useState(
    transaction.favorecidoId == null ? '' : String(transaction.favorecidoId),
  )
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
    if (
      !favorecidosLoading &&
      !favorecidosError &&
      favorecidoId &&
      !favorecidos.some((favorecido) => String(favorecido.id) === favorecidoId)
    ) {
      setFavorecidoId('')
    }
  }, [favorecidoId, favorecidos, favorecidosError, favorecidosLoading])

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
    const selectedFavorecido = favorecidos.find((favorecido) => String(favorecido.id) === favorecidoId)
    if (favorecidoId && !selectedFavorecido) {
      return setError('Selecione um favorecido válido ou escolha "Sem favorecido".')
    }

    setError('')
    setSaving(true)
    try {
      await onSaved(transaction.id, {
        description: description.trim(),
        amount: Math.round(value * 100) / 100,
        date,
        category: selectedCategory.name,
        categoriaId: selectedCategory.id,
        favorecidoId: selectedFavorecido?.id ?? null,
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
          <Field label="Favorecido (opcional)" htmlFor="edit-tx-favorecido">
            <SelectInput
              id="edit-tx-favorecido"
              value={favorecidoId}
              onChange={(event) => setFavorecidoId(event.target.value)}
              disabled={saving || favorecidosLoading}
            >
              <option value="">Sem favorecido</option>
              {favorecidos.map((favorecido) => (
                <option key={favorecido.id} value={favorecido.id}>{favorecido.nome}</option>
              ))}
            </SelectInput>
          </Field>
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
          {favorecidosLoading && (
            <p role="status" className="text-[13px] text-muted-foreground">Carregando favorecidos…</p>
          )}
          {favorecidosError && (
            <p role="alert" className="text-[13px] text-destructive">
              Não foi possível carregar favorecidos: {favorecidosError}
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
