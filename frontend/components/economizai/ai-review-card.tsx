'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Check, Sparkles, X } from 'lucide-react'
import { PAYMENT_METHODS, type Category, type EntryOptions, type Favorecido, type PaymentMethod, type TxType } from '@/types/finance'
import type { AiChatMessage, ReviewEntry } from '@/types/ai'
import { cn } from '@/lib/utils'
import { Field, Segmented, SelectInput, TextInput } from './primitives'

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function AiReviewCard({
  message,
  categories,
  favorecidos,
  favorecidosLoading,
  favorecidosError,
  paymentMethodIds,
  optionsLoading,
  optionsError,
  onSave,
  onDiscard,
}: {
  message: Extract<AiChatMessage, { status: 'parsed' }>
  categories: Category[]
  favorecidos: Favorecido[]
  favorecidosLoading: boolean
  favorecidosError: string
  paymentMethodIds: EntryOptions['paymentMethodIds']
  optionsLoading: boolean
  optionsError: string
  onSave: (id: string, entry: ReviewEntry) => void
  onDiscard: (id: string) => void
}) {
  const { entry, state } = message
  const [type, setType] = useState<TxType>(entry.type)
  const [description, setDescription] = useState(entry.description)
  const [amount, setAmount] = useState(String(entry.amount))
  const [date, setDate] = useState(entry.date)
  const [categoryId, setCategoryId] = useState(String(entry.categoriaId))
  const [payment, setPayment] = useState<PaymentMethod>(entry.payment)
  const [favorecidoId, setFavorecidoId] = useState(
    entry.favorecidoId == null ? '' : String(entry.favorecidoId),
  )
  const [validationError, setValidationError] = useState('')
  const availableCategories = categories.filter((category) => category.type === categoryTypeForTransaction(type))
  const isPending = state === 'pending'

  useEffect(() => {
    if (!availableCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(String(availableCategories[0]?.id ?? ''))
    }
  }, [availableCategories, categoryId])

  function changeType(nextType: TxType) {
    setType(nextType)
    const nextCategories = categories.filter((category) => category.type === categoryTypeForTransaction(nextType))
    if (!nextCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(String(nextCategories[0]?.id ?? ''))
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const numericAmount = Number(amount.replace(',', '.'))
    const selectedCategory = availableCategories.find((category) => String(category.id) === categoryId)
    if (!description.trim()) return setValidationError('Informe uma descrição.')
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return setValidationError('Informe um valor maior que zero.')
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setValidationError('Informe uma data válida.')
    if (!selectedCategory) return setValidationError('Selecione uma categoria.')
    const paymentMethodId = paymentMethodIds[payment]
    if (paymentMethodId === undefined) {
      return setValidationError('A forma de pagamento selecionada não está disponível para salvar.')
    }
    const selectedFavorecido = favorecidos.find((favorecido) => String(favorecido.id) === favorecidoId)
    if (favorecidoId && !selectedFavorecido) {
      return setValidationError('Selecione um favorecido válido ou escolha "Sem favorecido".')
    }

    setValidationError('')
    onSave(message.id, {
      description: description.trim(),
      amount: Math.round(numericAmount * 100) / 100,
      date,
      category: selectedCategory.name,
      categoriaId: selectedCategory.id,
      favorecidoId: selectedFavorecido?.id ?? null,
      type,
      payment,
      paymentMethodId,
    })
  }

  return (
    <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-border/80 bg-card p-4 animate-in fade-in slide-in-from-bottom-1 duration-300">
      <div className="flex items-center gap-2 text-xs font-medium text-foreground/80">
        <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
        Revisar dados extraídos
      </div>
      <form className="mt-4 flex flex-col gap-3" onSubmit={submit} noValidate>
        <fieldset disabled={!isPending} className="contents">
          <Segmented
            label="Tipo de lançamento"
            size="sm"
            value={type}
            onChange={changeType}
            options={[
              { value: 'despesa', label: 'Despesa' },
              { value: 'receita', label: 'Receita' },
            ]}
          />
          <Field label="Descrição" htmlFor={`ai-desc-${message.id}`}>
            <TextInput
              id={`ai-desc-${message.id}`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" htmlFor={`ai-amount-${message.id}`}>
              <TextInput
                id={`ai-amount-${message.id}`}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular"
              />
            </Field>
            <Field label="Data" htmlFor={`ai-date-${message.id}`}>
              <TextInput
                id={`ai-date-${message.id}`}
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Categoria" htmlFor={`ai-category-${message.id}`}>
            <SelectInput
              id={`ai-category-${message.id}`}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={optionsLoading || !!optionsError || availableCategories.length === 0}
            >
              {availableCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Forma de pagamento" htmlFor={`ai-payment-${message.id}`}>
            <SelectInput
              id={`ai-payment-${message.id}`}
              value={payment}
              onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Favorecido (opcional)" htmlFor={`ai-favorecido-${message.id}`}>
            <SelectInput
              id={`ai-favorecido-${message.id}`}
              value={favorecidoId}
              onChange={(e) => setFavorecidoId(e.target.value)}
              disabled={favorecidosLoading}
            >
              <option value="">Sem favorecido</option>
              {favorecidos.map((favorecido) => (
                <option key={favorecido.id} value={favorecido.id}>{favorecido.nome}</option>
              ))}
            </SelectInput>
          </Field>
        </fieldset>

        {optionsLoading && <p role="status" className="text-xs text-muted-foreground">Carregando categorias…</p>}
        {optionsError && <p role="alert" className="text-xs text-destructive">{optionsError}</p>}
        {favorecidosLoading && <p role="status" className="text-xs text-muted-foreground">Carregando favorecidos…</p>}
        {favorecidosError && (
          <p role="alert" className="text-xs text-destructive">
            Não foi possível carregar favorecidos: {favorecidosError}
          </p>
        )}
        {validationError && <p role="alert" className="text-xs text-destructive">{validationError}</p>}
        {message.saveError && <p role="alert" className="text-xs text-destructive">{message.saveError}</p>}

        <div className="flex gap-2 border-t border-border/70 pt-3">
          {state === 'pending' ? (
            <>
              <button
                type="submit"
                disabled={optionsLoading || !!optionsError || availableCategories.length === 0}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
              >
                <Check className="size-4" aria-hidden="true" /> Confirmar e salvar
              </button>
              <button
                type="button"
                onClick={() => onDiscard(message.id)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" /> Cancelar / Descartar
              </button>
            </>
          ) : state === 'saving' ? (
            <p role="status" className="text-sm text-muted-foreground">Salvando lançamento…</p>
          ) : (
            <p className={cn('flex items-center gap-1.5 text-sm', state === 'saved' ? 'text-primary' : 'text-muted-foreground')}>
              {state === 'saved' ? (
                <>
                  <Check className="size-4" aria-hidden="true" /> Salvo nos seus lançamentos
                </>
              ) : (
                'Lançamento descartado'
              )}
            </p>
          )}
        </div>
      </form>
    </div>
  )
}
