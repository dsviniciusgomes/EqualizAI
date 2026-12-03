<<<<<<< Updated upstream
import { PAYMENT_METHODS, type Transaction } from './types'
import { getApiUrl } from '@/lib/api'
import { getSupabaseClient } from '@/lib/supabase'
=======
<<<<<<< HEAD
import type { Transaction } from './types'
import type { FinanceCategory } from './entry-options'
=======
import { PAYMENT_METHODS, type Transaction } from './types'
import { getApiUrl } from '@/lib/api'
import { getSupabaseClient } from '@/lib/supabase'
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes

export function mapCategoryNames(
  rows: { id: unknown; name: unknown }[],
): ReadonlyMap<number, string> {
  const categoryNames = new Map<number, string>()
  for (const row of rows) {
    const id = Number(row.id)
    const validId =
      Number.isSafeInteger(id) &&
      ((typeof row.id === 'number' && Number.isSafeInteger(row.id)) ||
        (typeof row.id === 'string' && /^\d+$/.test(row.id)))
    if (!validId || typeof row.name !== 'string') {
      throw new Error('A tabela categoria contém um registro com dados inválidos.')
    }
    categoryNames.set(id, row.name)
  }
  return categoryNames
}
<<<<<<< Updated upstream

=======

<<<<<<< HEAD
export interface AiExtraction {
  description: string
  amount: number
  date: string
  tipo: 'receita' | 'despesa'
  categoria: string
  categoria_id: number | null
  forma_pagamento: string
}

export async function processTransacao(
  text: string,
  userId: string,
  accessToken: string,
  categories: FinanceCategory[],
) {
  const response = await fetch(`${API_URL}/ia/processar-transacao`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      texto: text,
      user_id: userId,
      categorias: categories.map((category) => ({
        id: category.id,
        nome: category.name,
        tipo: category.type === 'receita' ? 'income' : 'expense',
      })),
    }),
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(detail || `Falha ao interpretar lançamento (${response.status}).`)
  }

  const result = (await response.json()) as { extracao_ia?: AiExtraction }
  if (!result.extracao_ia) throw new Error('A resposta da IA não contém os dados interpretados.')
  return result.extracao_ia
}

export async function createLancamento(
  transaction: Omit<Transaction, 'id'>,
  userId: string,
  accessToken: string,
) {
  const response = await fetch(`${API_URL}/lancamentos`, {
=======
>>>>>>> Stashed changes
export function mapLancamento(
  row: Record<string, unknown>,
  categoryNames?: ReadonlyMap<number, string>,
): Transaction {
  const amount = Number(row.amount)
  const type = row.tipo

  if (
    (typeof row.id !== 'string' && typeof row.id !== 'number') ||
    typeof row.date !== 'string' ||
    !Number.isFinite(amount) ||
    (type !== 'receita' && type !== 'despesa')
  ) {
    throw new Error('A tabela lancamento contém um registro com dados inválidos.')
  }

  const categoryRelation = Array.isArray(row.categoria) ? row.categoria[0] : row.categoria
  const relatedCategoryName =
    typeof categoryRelation === 'object' &&
    categoryRelation !== null &&
    'name' in categoryRelation &&
    typeof categoryRelation.name === 'string'
      ? categoryRelation.name
      : undefined
  const categoryId = row.categoria_id
  const normalizedCategoryId = Number(categoryId)
  const validCategoryId =
    Number.isSafeInteger(normalizedCategoryId) &&
    ((typeof categoryId === 'number' && Number.isSafeInteger(categoryId)) ||
      (typeof categoryId === 'string' && /^\d+$/.test(categoryId)))
  const categoryNameFromId = validCategoryId ? categoryNames?.get(normalizedCategoryId) : undefined
  const category =
    relatedCategoryName ??
    categoryNameFromId ??
    (typeof row.category === 'string' ? row.category : undefined)
  const payment = row.payment ?? row.forma_pagamento
  const paymentMethod = PAYMENT_METHODS.find((method) => method === payment) ?? 'Pix'

  return {
    id: String(row.id),
    description: typeof row.description === 'string' ? row.description : 'Lançamento',
    amount: Math.abs(amount),
    date: row.date,
    category: category ?? 'Outros',
    categoriaId: validCategoryId ? normalizedCategoryId : undefined,
    type,
    payment: paymentMethod,
    source: row.source === 'ia' ? 'ia' : 'manual',
  }
}

export async function createLancamento(transaction: Omit<Transaction, 'id'> & { categoriaId: number }) {
  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${error.message}`)
  if (!data.session?.access_token) {
    throw new Error('Sua sessão expirou. Entre novamente para salvar o lançamento.')
  }

  const response = await fetch(getApiUrl('/lancamentos'), {
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({
      description: transaction.description,
      amount: transaction.amount,
      date: transaction.date,
<<<<<<< Updated upstream
      tipo: transaction.type,
      categoria_id: transaction.categoriaId,
=======
<<<<<<< HEAD
      user_id: userId,
      categoria_id: transaction.categoryId ?? null,
      forma_pagamento_id: transaction.paymentMethodId ?? null,
=======
      tipo: transaction.type,
      categoria_id: transaction.categoriaId,
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
    }),
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(detail || `Falha ao salvar lançamento (${response.status}).`)
  }

  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
    throw new Error('A API não retornou o lançamento cadastrado.')
  }
  const rows = payload.data
  const row = Array.isArray(rows) ? rows[0] : rows
  if (
    typeof row !== 'object' ||
    row === null ||
    !('id' in row) ||
    (typeof row.id !== 'string' && typeof row.id !== 'number')
  ) {
    throw new Error('A API não retornou um identificador válido para o lançamento.')
  }
  return String(row.id)
}
