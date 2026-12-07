import { PAYMENT_METHODS, type NewTransaction, type Transaction } from '@/types/finance'
import type { AiExtraction } from '@/types/ai'
import { getApiUrl } from '@/lib/api'
import { getSupabaseClient } from '@/services/supabase'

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
    (extraction.tipo === 'receita' || extraction.tipo === 'despesa') &&
    'forma_pagamento' in extraction &&
    typeof extraction.forma_pagamento === 'string'
  )
}

async function getAccessToken() {
  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${error.message}`)
  if (!data.session?.access_token) {
    throw new Error('Sua sessão expirou. Entre novamente para continuar.')
  }
  return data.session.access_token
}

async function responseError(response: Response, action: string) {
  const details = await response.text()
  let message = `HTTP ${response.status} ${response.statusText}: ${details || 'resposta sem detalhes'}`
  try {
    const payload: unknown = JSON.parse(details)
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'detail' in payload &&
      typeof payload.detail === 'string'
    ) {
      message = payload.detail
    }
  } catch {
    // Keep the response text when the API does not return JSON.
  }
  return new Error(message || `Falha ao ${action} (${response.status}).`)
}

export async function processTransacao(text: string) {
  const accessToken = await getAccessToken()
  const response = await fetch(getApiUrl('/ia/processar-transacao'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ texto: text }),
  })

  if (!response.ok) throw await responseError(response, 'interpretar lançamento')
  const payload: unknown = await response.json()
  if (!isAiExtractionResponse(payload)) {
    throw new Error('A API retornou uma resposta de extração inválida.')
  }
  return payload.extracao_ia
}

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
  const paymentMethodId =
    row.forma_pagamento_id === null || row.forma_pagamento_id === undefined
      ? undefined
      : Number(row.forma_pagamento_id)
  const rawFavorecidoId = row.favorecido_id
  const normalizedFavorecidoId = Number(rawFavorecidoId)
  const validFavorecidoId =
    Number.isSafeInteger(normalizedFavorecidoId) &&
    ((typeof rawFavorecidoId === 'number' && Number.isSafeInteger(rawFavorecidoId)) ||
      (typeof rawFavorecidoId === 'string' && /^\d+$/.test(rawFavorecidoId)))
  if (rawFavorecidoId !== null && rawFavorecidoId !== undefined && !validFavorecidoId) {
    throw new Error('A tabela lancamento contém um favorecido inválido.')
  }

  return {
    id: String(row.id),
    description: typeof row.description === 'string' ? row.description : 'Lançamento',
    amount: Math.abs(amount),
    date: row.date,
    category: category ?? 'Outros',
    categoriaId: validCategoryId ? normalizedCategoryId : undefined,
    favorecidoId: validFavorecidoId ? normalizedFavorecidoId : null,
    type,
    payment: paymentMethod,
    paymentMethodId: Number.isSafeInteger(paymentMethodId) ? paymentMethodId : undefined,
    source: row.source === 'ia' ? 'ia' : 'manual',
  }
}

export async function createLancamento(transaction: NewTransaction) {
  const accessToken = await getAccessToken()
  const response = await fetch(getApiUrl('/lancamentos'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      description: transaction.description,
      amount: transaction.amount,
      date: transaction.date,
      tipo: transaction.type,
      categoria_id: transaction.categoriaId,
      favorecido_id: transaction.favorecidoId ?? null,
      forma_pagamento_id: transaction.paymentMethodId ?? null,
    }),
  })

  if (!response.ok) throw await responseError(response, 'salvar lançamento')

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

export async function updateLancamento(id: string, transaction: NewTransaction) {
  const accessToken = await getAccessToken()
  const response = await fetch(getApiUrl(`/lancamentos/${encodeURIComponent(id)}`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      description: transaction.description,
      amount: transaction.amount,
      date: transaction.date,
      tipo: transaction.type,
      categoria_id: transaction.categoriaId,
      favorecido_id: transaction.favorecidoId ?? null,
      forma_pagamento_id: transaction.paymentMethodId ?? null,
    }),
  })

  if (!response.ok) throw await responseError(response, 'atualizar lançamento')

  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
    throw new Error('A API não confirmou a atualização do lançamento.')
  }
  const rows = payload.data
  const row = Array.isArray(rows) ? rows[0] : rows
  if (
    typeof row !== 'object' ||
    row === null ||
    !('id' in row) ||
    String(row.id) !== id
  ) {
    throw new Error('A API não confirmou a atualização deste lançamento.')
  }
}
