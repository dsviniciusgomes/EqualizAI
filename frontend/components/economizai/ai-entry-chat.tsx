'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUp, Check, Sparkles, X } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import { processTransacao } from '@/lib/finance/api'
import { parseNaturalLanguage } from '@/lib/finance/ai-parser'
import { loadEntryOptions, type EntryOptions } from '@/lib/finance/entry-options'
import { PAYMENT_METHODS, type Category, type NewTransaction, type PaymentMethod, type TxType } from '@/lib/finance/types'
import { cn } from '@/lib/utils'
import { Field, Panel, PanelHeader, Segmented, SelectInput, TextInput } from './primitives'

type ReviewEntry = Omit<NewTransaction, 'source'>
type Message =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'ai'; status: 'thinking' }
  | {
      id: string
      role: 'ai'
      status: 'parsed'
      entry: ReviewEntry
      state: 'pending' | 'saving' | 'saved' | 'discarded'
      saveError?: string
    }
  | { id: string; role: 'ai'; status: 'error'; text: string }

const SUGGESTIONS = [
  'Gastei 45 no mercado hoje com o cartão',
  'Recebi 1.200 de freelance por pix',
  'Paguei 89,90 de internet ontem no boleto',
]

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function AiEntryChat() {
  const { addTransaction, today } = useFinance()
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)
  const [options, setOptions] = useState<EntryOptions>({ categories: [], paymentMethodIds: {} })
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsError, setOptionsError] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    let active = true
    void loadEntryOptions()
      .then((loaded) => {
        if (active) setOptions(loaded)
      })
      .catch((error: unknown) => {
        if (active) {
          setOptionsError(error instanceof Error ? error.message : 'Não foi possível carregar as opções.')
        }
      })
      .finally(() => {
        if (active) setOptionsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  async function process(text: string) {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const userMessageId = crypto.randomUUID()
    const aiId = crypto.randomUUID()
    setMessages((current) => [
      ...current,
      { id: userMessageId, role: 'user', text: trimmed },
      { id: aiId, role: 'ai', status: 'thinking' },
    ])
    setInput('')
    setBusy(true)

    try {
      if (optionsLoading) throw new Error('Aguarde o carregamento das categorias antes de usar a IA.')
      if (optionsError) throw new Error(optionsError)
      const extraction = await processTransacao(trimmed)
      const type = extraction.tipo
      const category = options.categories.find(
        (option) =>
          option.id === extraction.categoria_id &&
          option.type === categoryTypeForTransaction(type),
      )
      if (!category) throw new Error('A IA não retornou uma categoria válida para este tipo de lançamento.')

      const localEntry = parseNaturalLanguage(trimmed, today)
      const payment =
        PAYMENT_METHODS.find((method) => method === extraction.forma_pagamento) ??
        localEntry?.payment ??
        'Pix'
      const entry: ReviewEntry = {
        description: extraction.description,
        amount: extraction.amount,
        date: extraction.date,
        category: category.name,
        categoriaId: category.id,
        type,
        payment,
        paymentMethodId: options.paymentMethodIds[payment],
      }

      setMessages((current) =>
        current.map((message) =>
          message.id === aiId
            ? { id: aiId, role: 'ai', status: 'parsed', entry, state: 'pending' }
            : message,
        ),
      )
    } catch (error) {
      console.error('Falha ao chamar a API de processamento de transações:', error)
      setMessages((current) =>
        current.map((message) =>
          message.id === aiId
            ? {
                id: aiId,
                role: 'ai',
                status: 'error',
                text: error instanceof Error
                  ? error.message
                  : 'Não foi possível processar sua movimentação. Verifique a conexão com a API e tente novamente.',
              }
            : message,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  async function resolve(id: string, data: ReviewEntry) {
    const target = messages.find((message) => message.id === id)
    if (!target || target.role !== 'ai' || target.status !== 'parsed' || target.state !== 'pending') return

    setMessages((current) =>
      current.map((message) =>
        message.id === id && message.role === 'ai' && message.status === 'parsed'
          ? { ...message, state: 'saving', saveError: undefined }
          : message,
      ),
    )
    try {
      await addTransaction({ ...data, source: 'ia' })
    } catch (saveError) {
      setMessages((current) =>
        current.map((message) =>
          message.id === id && message.role === 'ai' && message.status === 'parsed'
            ? {
                ...message,
                state: 'pending',
                saveError: saveError instanceof Error ? saveError.message : 'Não foi possível salvar o lançamento.',
              }
            : message,
        ),
      )
      return
    }
    setMessages((current) =>
      current.map((message) =>
        message.id === id && message.role === 'ai' && message.status === 'parsed'
          ? { ...message, state: 'saved', saveError: undefined }
          : message,
      ),
    )
  }

  function discard(id: string) {
    setMessages((current) =>
      current.map((message) =>
        message.id === id && message.role === 'ai' && message.status === 'parsed' && message.state === 'pending'
          ? { ...message, state: 'discarded', saveError: undefined }
          : message,
      ),
    )
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void process(input)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return
      e.preventDefault()
      void process(input)
    }
  }

  return (
    <Panel className="flex flex-col">
      <PanelHeader
        title="Processar com IA"
        description="Descreva a movimentação em linguagem natural"
        action={
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_4px_14px_-4px] shadow-primary/50">
            <Sparkles className="size-[17px]" aria-hidden="true" />
          </span>
        }
      />

      <div
        ref={scrollRef}
        className="mx-6 mt-5 flex min-h-[260px] max-h-[340px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-background p-4"
        aria-live="polite"
      >
        {!messages.length && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
            <p className="max-w-xs text-sm text-muted-foreground text-pretty">
              Experimente uma das frases abaixo. A IA extrai valor, data, categoria e forma de pagamento.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void process(suggestion)}
                  disabled={busy || optionsLoading || !!optionsError}
                  className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground/80 transition-all hover:-translate-y-px hover:border-primary/40 hover:text-foreground disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => {
          if (message.role === 'user') {
            return (
              <div key={message.id} className="flex justify-end animate-in fade-in slide-in-from-bottom-1 duration-300">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-foreground px-4 py-2.5 text-sm text-background">
                  {message.text}
                </p>
              </div>
            )
          }
          if (message.status === 'thinking') {
            return (
              <div key={message.id} className="flex items-center gap-2 text-xs text-muted-foreground animate-in fade-in">
                <span className="flex gap-1" aria-hidden="true">
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="size-1.5 animate-bounce rounded-full bg-primary/70"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </span>
                Analisando sua frase…
              </div>
            )
          }
          if (message.status === 'error') {
            return (
              <p
                key={message.id}
                role="alert"
                className="max-w-[85%] rounded-2xl rounded-bl-md border border-border bg-card px-4 py-2.5 text-sm text-muted-foreground animate-in fade-in"
              >
                {message.text}
              </p>
            )
          }
          return (
            <ParsedCard
              key={message.id}
              message={message}
              categories={options.categories}
              paymentMethodIds={options.paymentMethodIds}
              optionsLoading={optionsLoading}
              optionsError={optionsError}
              onSave={resolve}
              onDiscard={discard}
            />
          )
        })}
      </div>

      <form onSubmit={handleSubmit} className="p-6">
        <div className="flex items-end gap-2 rounded-2xl border border-input bg-card p-2 pl-4 transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/12">
          <label htmlFor="ai-input" className="sr-only">
            Descreva sua movimentação
          </label>
          <textarea
            id="ai-input"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ex.: Gastei 45 no mercado hoje com o cartão"
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground/70"
          />
          <button
            type="submit"
            disabled={!input.trim() || busy || optionsLoading || !!optionsError}
            aria-label="Enviar para a IA"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all hover:brightness-105 active:scale-95 disabled:bg-muted disabled:text-muted-foreground"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </form>
    </Panel>
  )
}

function ParsedCard({
  message,
  categories,
  paymentMethodIds,
  optionsLoading,
  optionsError,
  onSave,
  onDiscard,
}: {
  message: Extract<Message, { status: 'parsed' }>
  categories: Category[]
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

    setValidationError('')
    onSave(message.id, {
      description: description.trim(),
      amount: Math.round(numericAmount * 100) / 100,
      date,
      category: selectedCategory.name,
      categoriaId: selectedCategory.id,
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
        </fieldset>

        {optionsLoading && <p role="status" className="text-xs text-muted-foreground">Carregando categorias…</p>}
        {optionsError && <p role="alert" className="text-xs text-destructive">{optionsError}</p>}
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
