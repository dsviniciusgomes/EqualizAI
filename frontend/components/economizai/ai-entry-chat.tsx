'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUp, Sparkles } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import { processTransacao } from '@/services/backend-api'
import { parseNaturalLanguage } from '@/lib/finance/ai-parser'
import { loadEntryOptions } from '@/services/finance-options'
import type { AiChatMessage, ReviewEntry } from '@/types/ai'
import { PAYMENT_METHODS, type Category, type EntryOptions, type TxType } from '@/types/finance'
import { Panel, PanelHeader } from './primitives'
import { AiReviewCard } from './ai-review-card'

type Message = AiChatMessage

const SUGGESTIONS = [
  'Gastei 45 no mercado hoje com o cartão',
  'Recebi 1.200 de freelance por pix',
  'Paguei 89,90 de internet ontem no boleto',
]

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function AiEntryChat() {
  const {
    addTransaction,
    today,
    favorecidos,
    favorecidosLoading,
    favorecidosError,
  } = useFinance()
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
            <AiReviewCard
              key={message.id}
              message={message}
              categories={options.categories}
              favorecidos={favorecidos}
              favorecidosLoading={favorecidosLoading}
              favorecidosError={favorecidosError}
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

