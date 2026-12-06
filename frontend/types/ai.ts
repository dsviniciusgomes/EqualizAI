import type { NewTransaction, Transaction, TxType } from './finance'

export interface AiExtraction {
  description: string
  amount: number
  date: string
  tipo: TxType
  categoria_id: number
  categoria: string
  forma_pagamento: string
}

export interface ParsedEntry extends Omit<Transaction, 'id' | 'source'> {
  confidence: number
}

export type ReviewEntry = Omit<NewTransaction, 'source'>

export type AiChatMessage =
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
