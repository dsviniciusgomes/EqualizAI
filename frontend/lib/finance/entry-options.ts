import { getSupabaseClient } from '@/lib/supabase'
import { PAYMENT_METHODS, type PaymentMethod, type TxType } from './types'

export interface FinanceCategory {
  id: number
  name: string
  type: TxType
}

export interface EntryOptions {
  categories: FinanceCategory[]
  paymentMethodIds: Partial<Record<PaymentMethod, number>>
}

function categoryType(value: unknown): TxType | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLocaleLowerCase('pt-BR')
  if (normalized === 'expense' || normalized === 'despesa') return 'despesa'
  if (normalized === 'income' || normalized === 'receita') return 'receita'
  return null
}

function paymentLabel(row: Record<string, unknown>) {
  const value =
    row.name ?? row.nome ?? row.nome_forma_pagamento ?? row.descricao ?? row.forma_pagamento
  return typeof value === 'string' ? value.trim() : ''
}

function normalizedPayment(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}

export async function loadEntryOptions(userId: string): Promise<EntryOptions> {
  const supabase = getSupabaseClient()
  const [categoryResult, paymentResult] = await Promise.all([
    supabase
      .from('categoria')
      .select('*')
      .or(`user_id.is.null,user_id.eq.${userId}`),
    supabase.from('forma_pagamento').select('*'),
  ])

  if (categoryResult.error) throw new Error(`Não foi possível carregar as categorias: ${categoryResult.error.message}`)
  if (paymentResult.error) {
    throw new Error(`Não foi possível carregar as formas de pagamento: ${paymentResult.error.message}`)
  }

  const categories = (categoryResult.data ?? []).flatMap((raw) => {
    const row = raw as Record<string, unknown>
    const id = Number(row.id ?? row.categoria_id ?? row.id_categoria)
    const nameValue = row.name ?? row.nome ?? row.nome_categoria ?? row.categoria ?? row.descricao
    const name = typeof nameValue === 'string' ? nameValue.trim() : ''
    const type = categoryType(row.type ?? row.tipo ?? row.category_type ?? row.tipo_categoria)
    const owner = row.user_id

    return Number.isInteger(id) && name && type && (owner === null || owner === userId)
      ? [{ id, name, type }]
      : []
  })

  const paymentMethodIds: EntryOptions['paymentMethodIds'] = {}
  for (const raw of paymentResult.data ?? []) {
    const row = raw as Record<string, unknown>
    const id = Number(row.id ?? row.id_forma_pagamento ?? row.forma_pagamento_id)
    const label = paymentLabel(row)
    const method = PAYMENT_METHODS.find(
      (candidate) => normalizedPayment(candidate) === normalizedPayment(label),
    )
    if (method && Number.isInteger(id)) paymentMethodIds[method] = id
  }

  return { categories, paymentMethodIds }
}
