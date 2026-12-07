import type { BankAccountSummary, Category, CategoryType, Favorecido, Transaction } from '@/types/finance'
import { getSupabaseClient } from '@/services/supabase'
import { mapCategoryNames, mapLancamento } from '@/services/backend-api'

function parseCategory(row: {
  id: unknown
  name: unknown
  type: unknown
  is_system: unknown
}): Category {
  const id = Number(row.id)
  if (
    !Number.isSafeInteger(id) ||
    typeof row.name !== 'string' ||
    (row.type !== 'income' && row.type !== 'expense') ||
    typeof row.is_system !== 'boolean'
  ) {
    throw new Error('Uma categoria cadastrada contém dados inválidos.')
  }
  return { id, name: row.name, type: row.type, is_system: row.is_system }
}

export async function loadTransactionsForUser(userId: string): Promise<Transaction[]> {
  const supabase = getSupabaseClient()
  const [transactionsResult, categoriesResult] = await Promise.all([
    supabase
      .from('lancamento')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false }),
    supabase
      .from('categoria')
      .select('id, name')
      .order('is_system', { ascending: false })
      .order('name', { ascending: true }),
  ])

  if (transactionsResult.error) throw transactionsResult.error
  if (categoriesResult.error) throw categoriesResult.error
  const categoryNames = mapCategoryNames(categoriesResult.data ?? [])
  return (transactionsResult.data ?? []).map((row) =>
    mapLancamento(row as Record<string, unknown>, categoryNames),
  )
}

export async function loadFavorecidosForUser(userId: string): Promise<Favorecido[]> {
  const { data, error } = await getSupabaseClient()
    .from('favorecido')
    .select('id, user_id, nome, created_at')
    .eq('user_id', userId)
    .order('nome', { ascending: true })

  if (error) throw error
  return (data ?? []).map((row) => {
    const id = Number(row.id)
    if (
      !Number.isSafeInteger(id) ||
      row.user_id !== userId ||
      typeof row.nome !== 'string' ||
      !row.nome.trim() ||
      typeof row.created_at !== 'string'
    ) {
      throw new Error('Um favorecido cadastrado contém dados inválidos.')
    }
    return { id, user_id: userId, nome: row.nome, created_at: row.created_at }
  })
}

export async function deleteTransactionById(id: string) {
  const { data, error } = await getSupabaseClient()
    .from('lancamento')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Lançamento não encontrado ou sem permissão para exclusão.')
}

export async function loadBankAccountSummary(): Promise<BankAccountSummary> {
  const supabase = getSupabaseClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  const userId = sessionData.session?.user.id
  if (!userId) throw new Error('Não há uma sessão autenticada.')

  const { data: accounts, error: accountError } = await supabase
    .from('conta_bancaria')
    .select('saldo_inicial')
    .eq('user_id', userId)
  if (accountError) throw accountError

  const openingBalance = (accounts ?? []).reduce((total, account) => {
    const balance = Number(account.saldo_inicial ?? 0)
    if (!Number.isFinite(balance)) {
      throw new Error('A tabela conta_bancaria contém um saldo inicial inválido.')
    }
    return total + balance
  }, 0)

  return { openingBalance, accountCount: accounts?.length ?? 0 }
}

export async function loadManagedCategories(): Promise<{ userId: string; categories: Category[] }> {
  const supabase = getSupabaseClient()
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw userError
  if (!userData.user) throw new Error('Sua sessão expirou. Entre novamente para carregar as categorias.')

  const { data, error } = await supabase
    .from('categoria')
    .select('id, name, type, is_system')
    .order('is_system', { ascending: false })
    .order('name', { ascending: true })
  if (error) throw error

  return {
    userId: userData.user.id,
    categories: (data ?? []).map((row) => parseCategory(row)),
  }
}

export async function saveManagedCategory(
  userId: string,
  name: string,
  type: CategoryType,
  categoryId?: number,
): Promise<Category> {
  const supabase = getSupabaseClient()
  if (categoryId !== undefined) {
    const { data, error } = await supabase
      .from('categoria')
      .update({ name, type })
      .eq('id', categoryId)
      .eq('user_id', userId)
      .eq('is_system', false)
      .select('id, name, type, is_system')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Categoria não encontrada ou sem permissão para edição.')
    return parseCategory(data)
  }

  const { data, error } = await supabase
    .from('categoria')
    .insert({ name, type, user_id: userId, is_system: false })
    .select('id, name, type, is_system')
    .single()
  if (error) throw error
  return parseCategory(data)
}

export async function deleteManagedCategory(categoryId: number, userId: string) {
  const { data, error } = await getSupabaseClient()
    .from('categoria')
    .delete()
    .eq('id', categoryId)
    .eq('user_id', userId)
    .eq('is_system', false)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Categoria não encontrada ou sem permissão para exclusão.')
}
