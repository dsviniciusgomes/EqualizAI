import { getSupabaseClient } from '@/lib/supabase'
import { PAYMENT_METHODS, type Category, type PaymentMethod } from './types'

export interface EntryOptions {
  categories: Category[]
  paymentMethodIds: Partial<Record<PaymentMethod, number>>
}

function paymentLabel(row: Record<string, unknown>) {
  const value = row.name ?? row.nome ?? row.nome_forma_pagamento ?? row.descricao ?? row.forma_pagamento
  return typeof value === 'string' ? value.trim() : ''
}

function normalizedPayment(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}

export async function loadEntryOptions(): Promise<EntryOptions> {
  const supabase = getSupabaseClient()
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${userError.message}`)
  if (!userData.user) throw new Error('Sua sessão expirou. Entre novamente para carregar as categorias.')

  const userId = userData.user.id
  const [categoryResult, paymentResult] = await Promise.all([
    supabase
      .from('categoria')
      .select('id, name, type, is_system, user_id')
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .order('is_system', { ascending: false })
      .order('name', { ascending: true }),
    supabase.from('forma_pagamento').select('*'),
  ])

  if (categoryResult.error) throw new Error(`Não foi possível carregar as categorias: ${categoryResult.error.message}`)
  if (paymentResult.error) {
    throw new Error(`Não foi possível carregar as formas de pagamento: ${paymentResult.error.message}`)
  }

  const categories = (categoryResult.data ?? []).map((row) => {
    const id = Number(row.id)
    if (
      !Number.isSafeInteger(id) ||
      typeof row.name !== 'string' ||
      (row.type !== 'income' && row.type !== 'expense') ||
      typeof row.is_system !== 'boolean' ||
      (row.user_id !== null && row.user_id !== userId)
    ) {
      throw new Error('Uma categoria cadastrada contém dados inválidos.')
    }
    return { id, name: row.name, type: row.type, is_system: row.is_system }
  })

  const paymentMethodIds: EntryOptions['paymentMethodIds'] = {}
  for (const raw of paymentResult.data ?? []) {
    const row = raw as Record<string, unknown>
    const id = Number(row.id ?? row.id_forma_pagamento ?? row.forma_pagamento_id)
    const label = paymentLabel(row)
    const method = PAYMENT_METHODS.find(
      (candidate) => normalizedPayment(candidate) === normalizedPayment(label),
    )
    if (method && Number.isSafeInteger(id)) paymentMethodIds[method] = id
  }

  return { categories, paymentMethodIds }
}
