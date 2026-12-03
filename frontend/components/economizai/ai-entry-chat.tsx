'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUp, Check, Sparkles, X } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
<<<<<<< HEAD
import { processTransacao } from '@/lib/finance/api'
import { loadEntryOptions, type EntryOptions, type FinanceCategory } from '@/lib/finance/entry-options'
import { PAYMENT_METHODS, type PaymentMethod, type Transaction, type TxType } from '@/lib/finance/types'
=======
import { parseNaturalLanguage, type ParsedEntry } from '@/lib/finance/ai-parser'
import { formatBRL, formatFullDate } from '@/lib/finance/format'
import { getApiUrl } from '@/lib/api'
import { getSupabaseClient } from '@/lib/supabase'
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
import { cn } from '@/lib/utils'
import { Field, Panel, PanelHeader, Segmented, SelectInput, TextInput } from './primitives'

type ReviewEntry = Omit<Transaction, 'id' | 'source'>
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

interface AiExtraction {
  description: string
  amount: number
  date: string
  categoria_id: number
  categoria: string
  tipo: 'receita' | 'despesa'
}

function isAiExtractionResponse(value: unknown): value is { extracao_ia: AiExtraction } {
  if (typeof value !== 'object' || value === null || !('extracao_ia' in value)) return false
  const extraction = value.extracao_ia
  return (
    typeof extraction === 'object' &&
    extraction !== null &&
    'description' in extraction &&
    typeof extraction.description === 'string' &&
    extraction.description.trim().length > 0 &&
    'amount' in extraction &&
    typeof extraction.amount === 'number' &&
    Number.isFinite(extraction.amount) &&
    extraction.amount > 0 &&
    'date' in extraction &&
    typeof extraction.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(extraction.date) &&
    'categoria_id' in extraction &&
    typeof extraction.categoria_id === 'number' &&
    Number.isSafeInteger(extraction.categoria_id) &&
    'categoria' in extraction &&
    typeof extraction.categoria === 'string' &&
    extraction.categoria.trim().length > 0 &&
    'tipo' in extraction &&
    (extraction.tipo === 'receita' || extraction.tipo === 'despesa')
  )
}

export function AiEntryChat() {
  const { addTransaction, userId, accessToken } = useFinance()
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

<<<<<<< Updated upstream
=======
<<<<<<< HEAD
  useEffect(() => {
    let active = true
    if (!userId) {
      setOptionsLoading(false)
      return
    }

    setOptionsLoading(true)
    setOptionsError('')
    void loadEntryOptions(userId)
      .then((loaded) => {
        if (active) setOptions(loaded)
      })
      .catch((error: unknown) => {
        if (active) setOptionsError(error instanceof Error ? error.message : 'Não foi possível carregar as opções.')
      })
      .finally(() => {
        if (active) setOptionsLoading(false)
      })

    return () => {
      active = false
    }
  }, [userId])

=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
  async function process(text: string) {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const userMessageId = crypto.randomUUID()
    const aiId = crypto.randomUUID()
    setMessages((m) => [...m, { id: userMessageId, role: 'user', text: trimmed }, { id: aiId, role: 'ai', status: 'thinking' }])
    setInput('')
    setBusy(true)
<<<<<<< Updated upstream

    try {
      const { data: sessionData, error: sessionError } = await getSupabaseClient().auth.getSession()
      if (sessionError) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${sessionError.message}`)
      const accessToken = sessionData.session?.access_token
      if (!accessToken) throw new Error('Sua sessão expirou. Entre novamente para usar a interpretação por IA.')

      const url = getApiUrl('/ia/processar-transacao')
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ texto: trimmed }),
      })

      if (!response.ok) {
        const details = await response.text()
        let errorMessage = `HTTP ${response.status} ${response.statusText}: ${details || 'resposta sem detalhes'}`
        try {
          const errorPayload: unknown = JSON.parse(details)
          if (
            typeof errorPayload === 'object' &&
            errorPayload !== null &&
            'detail' in errorPayload &&
            typeof errorPayload.detail === 'string'
          ) {
            errorMessage = errorPayload.detail
          }
        } catch {
          // Keep the response text when the API does not return JSON.
        }
        throw new Error(errorMessage)
      }

      const payload: unknown = await response.json()
      if (!isAiExtractionResponse(payload)) {
        throw new Error('A API retornou uma resposta de extração inválida.')
      }

      const localEntry = parseNaturalLanguage(trimmed, today)
      const entry: ParsedEntry = {
        description: payload.extracao_ia.description.trim(),
        amount: payload.extracao_ia.amount,
        date: payload.extracao_ia.date,
        category: payload.extracao_ia.categoria,
        categoriaId: payload.extracao_ia.categoria_id,
        type: payload.extracao_ia.tipo,
        payment: localEntry?.payment ?? 'Pix',
        confidence: localEntry ? Math.max(localEntry.confidence, 0.8) : 0.75,
      }

      setMessages((m) =>
        m.map((msg) =>
          msg.id === aiId ? { id: aiId, role: 'ai', status: 'parsed', entry, state: 'pending' } : msg,
        ),
      )
    } catch (error) {
=======
<<<<<<< HEAD
    try {
      if (!userId || !accessToken) throw new Error('Sua sessão expirou. Entre novamente para usar a IA.')
      const extraction = await processTransacao(trimmed, userId, accessToken, options.categories)
      const type = extraction.tipo === 'receita' ? 'receita' : 'despesa'
      const categoryOptions = options.categories.filter((category) => category.type === type)
      const extractedCategoryId = extraction.categoria_id
      const matchingCategory =
        categoryOptions.find((category) => category.id === extractedCategoryId) ??
        categoryOptions.find(
          (category) =>
            category.name.toLocaleLowerCase('pt-BR') === extraction.categoria.toLocaleLowerCase('pt-BR'),
        )
      const payment = PAYMENT_METHODS.find(
        (method) =>
          method.toLocaleLowerCase('pt-BR') === extraction.forma_pagamento.trim().toLocaleLowerCase('pt-BR'),
      ) ?? 'Pix'
      const entry: ReviewEntry = {
        description: extraction.description,
        amount: extraction.amount,
        date: extraction.date,
        type,
        category: matchingCategory?.name ?? extraction.categoria,
        categoryId: matchingCategory?.id ?? extractedCategoryId ?? undefined,
        payment,
        paymentMethodId: options.paymentMethodIds[payment],
      }
      setMessages((m) =>
        m.map((msg) =>
          msg.id !== aiId
            ? msg
            : { id: aiId, role: 'ai', status: 'parsed', entry, state: 'pending' },
        ),
      )
    } catch (error) {
      setMessages((m) =>
        m.map((msg) =>
          msg.id === aiId && msg.role === 'ai' && msg.status === 'thinking'
=======

    try {
      const { data: sessionData, error: sessionError } = await getSupabaseClient().auth.getSession()
      if (sessionError) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${sessionError.message}`)
      const accessToken = sessionData.session?.access_token
      if (!accessToken) throw new Error('Sua sessão expirou. Entre novamente para usar a interpretação por IA.')

      const url = getApiUrl('/ia/processar-transacao')
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ texto: trimmed }),
      })

      if (!response.ok) {
        const details = await response.text()
        let errorMessage = `HTTP ${response.status} ${response.statusText}: ${details || 'resposta sem detalhes'}`
        try {
          const errorPayload: unknown = JSON.parse(details)
          if (
            typeof errorPayload === 'object' &&
            errorPayload !== null &&
            'detail' in errorPayload &&
            typeof errorPayload.detail === 'string'
          ) {
            errorMessage = errorPayload.detail
          }
        } catch {
          // Keep the response text when the API does not return JSON.
        }
        throw new Error(errorMessage)
      }

      const payload: unknown = await response.json()
      if (!isAiExtractionResponse(payload)) {
        throw new Error('A API retornou uma resposta de extração inválida.')
      }

      const localEntry = parseNaturalLanguage(trimmed, today)
      const entry: ParsedEntry = {
        description: payload.extracao_ia.description.trim(),
        amount: payload.extracao_ia.amount,
        date: payload.extracao_ia.date,
        category: payload.extracao_ia.categoria,
        categoriaId: payload.extracao_ia.categoria_id,
        type: payload.extracao_ia.tipo,
        payment: localEntry?.payment ?? 'Pix',
        confidence: localEntry ? Math.max(localEntry.confidence, 0.8) : 0.75,
      }

      setMessages((m) =>
        m.map((msg) =>
          msg.id === aiId ? { id: aiId, role: 'ai', status: 'parsed', entry, state: 'pending' } : msg,
        ),
      )
    } catch (error) {
>>>>>>> Stashed changes
      console.error('Falha ao chamar a API de processamento de transações:', error)
      setMessages((m) =>
        m.map((msg) =>
          msg.id === aiId
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
            ? {
                id: aiId,
                role: 'ai',
                status: 'error',
<<<<<<< Updated upstream
                text: error instanceof Error
                  ? error.message
                  : 'Não foi possível processar sua movimentação. Verifique a conexão com a API e tente novamente.',
=======
<<<<<<< HEAD
                text: error instanceof Error ? error.message : 'Não foi possível interpretar o lançamento.',
>>>>>>> Stashed changes
              }
            : msg,
        ),
      )
    } finally {
      setBusy(false)
    }
<<<<<<< Updated upstream
=======
  }

  async function resolve(id: string, data: ReviewEntry) {
    const target = messages.find((msg) => msg.id === id)
    if (!target || target.role !== 'ai' || target.status !== 'parsed' || target.state !== 'pending') return
    setMessages((current) =>
      current.map((msg) =>
        msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
          ? { ...msg, state: 'saving', saveError: undefined }
          : msg,
      ),
    )
    try {
      await addTransaction({ ...data, source: 'ia' })
    } catch (saveError) {
      setMessages((current) =>
        current.map((msg) =>
          msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
            ? {
                ...msg,
                state: 'pending',
                saveError: saveError instanceof Error ? saveError.message : 'Não foi possível salvar o lançamento.',
              }
            : msg,
        ),
      )
      return
=======
                text: error instanceof Error
                  ? error.message
                  : 'Não foi possível processar sua movimentação. Verifique a conexão com a API e tente novamente.',
              }
            : msg,
        ),
      )
    } finally {
      setBusy(false)
    }
>>>>>>> Stashed changes
  }

  async function resolve(id: string, action: 'saved' | 'discarded') {
    const target = messages.find((msg) => msg.id === id)
    if (!target || target.role !== 'ai' || target.status !== 'parsed' || target.state !== 'pending') return
    if (action === 'saved') {
      const categoriaId = target.entry.categoriaId
      if (typeof categoriaId !== 'number' || !Number.isSafeInteger(categoriaId)) {
        setMessages((current) =>
          current.map((msg) =>
            msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
              ? { ...msg, saveError: 'A resposta da IA não incluiu uma categoria válida. Reprocesse a movimentação.' }
              : msg,
          ),
        )
        return
      }
      const { confidence: _confidence, ...data } = target.entry
      setMessages((current) =>
        current.map((msg) =>
          msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
            ? { ...msg, state: 'saving', saveError: undefined }
            : msg,
        ),
      )
      try {
        await addTransaction({ ...data, categoriaId, source: 'ia' })
      } catch (saveError) {
        setMessages((current) =>
          current.map((msg) =>
            msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
              ? {
                  ...msg,
                  state: 'pending',
                  saveError:
                    saveError instanceof Error ? saveError.message : 'Não foi possível salvar o lançamento.',
                }
              : msg,
          ),
        )
        return
      }
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
    }
    setMessages((m) =>
      m.map((msg) =>
        msg.id === id && msg.role === 'ai' && msg.status === 'parsed'
          ? { ...msg, state: 'saved', saveError: undefined }
          : msg,
      ),
    )
  }

  function discard(id: string) {
    setMessages((m) =>
      m.map((msg) =>
        msg.id === id && msg.role === 'ai' && msg.status === 'parsed' && msg.state === 'pending'
          ? { ...msg, state: 'discarded', saveError: undefined }
          : msg,
      ),
    )
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    process(input)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return
      e.preventDefault()
      process(input)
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
        className="mx-6 mt-5 flex min-h-[260px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-background p-4 max-h-[340px]"
        aria-live="polite"
      >
        {!messages.length && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
            <p className="max-w-xs text-sm text-muted-foreground text-pretty">
              Experimente uma das frases abaixo. A IA extrai valor, data, categoria e forma de pagamento.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => process(s)}
                  className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground/80 transition-all hover:-translate-y-px hover:border-primary/40 hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end animate-in fade-in slide-in-from-bottom-1 duration-300">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-foreground px-4 py-2.5 text-sm text-background">
                  {msg.text}
                </p>
              </div>
            )
          }
          if (msg.status === 'thinking') {
            return (
              <div key={msg.id} className="flex items-center gap-2 text-xs text-muted-foreground animate-in fade-in">
                <span className="flex gap-1" aria-hidden="true">
                  {[0, 150, 300].map((d) => (
                    <span
                      key={d}
                      className="size-1.5 animate-bounce rounded-full bg-primary/70"
                      style={{ animationDelay: `${d}ms` }}
                    />
                  ))}
                </span>
                Analisando sua frase…
              </div>
            )
          }
          if (msg.status === 'error') {
            return (
              <p key={msg.id} className="max-w-[85%] rounded-2xl rounded-bl-md border border-border bg-card px-4 py-2.5 text-sm text-muted-foreground animate-in fade-in">
                {msg.text}
              </p>
            )
          }
          return (
            <ParsedCard
              key={msg.id}
              message={msg}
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
            disabled={!input.trim() || busy}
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
  categories: FinanceCategory[]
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
  const [categoryId, setCategoryId] = useState(String(entry.categoryId ?? ''))
  const [payment, setPayment] = useState<PaymentMethod>(entry.payment)
  const [validationError, setValidationError] = useState('')
  const availableCategories = categories.filter((category) => category.type === type)
  const isPending = state === 'pending'

  useEffect(() => {
    if (!availableCategories.some((category) => String(category.id) === categoryId)) {
      const matchingCategory = availableCategories.find(
        (category) => category.name.toLocaleLowerCase('pt-BR') === entry.category.toLocaleLowerCase('pt-BR'),
      )
      setCategoryId(String(matchingCategory?.id ?? availableCategories[0]?.id ?? ''))
    }
  }, [availableCategories, categoryId, entry.category])

  function changeType(nextType: TxType) {
    setType(nextType)
    const nextCategories = categories.filter((category) => category.type === nextType)
    if (!nextCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(String(nextCategories[0]?.id ?? ''))
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const numericAmount = Number(amount.replace(',', '.'))
    const selectedCategory = availableCategories.find((category) => String(category.id) === categoryId)
    if (!description.trim()) return setValidationError('Informe uma descrição.')
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return setValidationError('Informe um valor maior que zero.')
    if (!date) return setValidationError('Informe a data.')
    if (!selectedCategory) return setValidationError('Selecione uma categoria.')
    if (paymentMethodIds[payment] === undefined) {
      return setValidationError('A forma de pagamento selecionada não está disponível para salvar.')
    }
    setValidationError('')
    onSave(message.id, {
      description: description.trim(),
      amount: Math.round(numericAmount * 100) / 100,
      date,
      type,
      category: selectedCategory.name,
      categoryId: selectedCategory.id,
      payment,
      paymentMethodId: paymentMethodIds[payment],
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
            <TextInput id={`ai-desc-${message.id}`} value={description} onChange={(e) => setDescription(e.target.value)} />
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
              <TextInput id={`ai-date-${message.id}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Categoria" htmlFor={`ai-category-${message.id}`}>
            <SelectInput
              id={`ai-category-${message.id}`}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={optionsLoading || !!optionsError}
            >
              <option value="">Selecione uma categoria</option>
              {availableCategories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Forma de pagamento" htmlFor={`ai-payment-${message.id}`}>
            <SelectInput
              id={`ai-payment-${message.id}`}
              value={payment}
              onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
            </SelectInput>
          </Field>
        </fieldset>
        {optionsLoading && <p role="status" className="text-xs text-muted-foreground">Carregando categorias…</p>}
        {optionsError && <p role="alert" className="text-xs text-destructive">{optionsError}</p>}
        {validationError && <p role="alert" className="text-xs text-destructive">{validationError}</p>}
        {message.saveError && (
          <p role="alert" className="text-xs text-destructive">
            {message.saveError}
          </p>
        )}
        <div className="flex gap-2 border-t border-border/70 pt-3">
          {state === 'pending' ? (
            <>
              <button
                type="submit"
                disabled={optionsLoading || !!optionsError || !availableCategories.length}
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
