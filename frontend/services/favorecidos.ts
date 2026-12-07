import { getSupabaseClient } from '@/services/supabase'
import type { Favorecido } from '@/types/finance'

async function getAuthenticatedUserId() {
  const { data, error } = await getSupabaseClient().auth.getUser()
  if (error) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${error.message}`)
  if (!data.user) throw new Error('Sua sessão expirou. Entre novamente para gerenciar favorecidos.')
  return data.user.id
}

function parseFavorecido(row: {
  id: unknown
  user_id: unknown
  nome: unknown
  created_at: unknown
}, userId: string): Favorecido {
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
}

export async function listarFavorecidos(): Promise<Favorecido[]> {
  const userId = await getAuthenticatedUserId()
  const { data, error } = await getSupabaseClient()
    .from('favorecido')
    .select('id, user_id, nome, created_at')
    .eq('user_id', userId)
    .order('nome', { ascending: true })

  if (error) throw error
  return (data ?? []).map((row) => parseFavorecido(row, userId))
}

export async function criarFavorecido(nome: string): Promise<Favorecido> {
  const trimmedName = nome.trim()
  if (!trimmedName) throw new Error('Informe um nome para o favorecido.')

  const userId = await getAuthenticatedUserId()
  const { data, error } = await getSupabaseClient()
    .from('favorecido')
    .insert({ nome: trimmedName, user_id: userId })
    .select('id, user_id, nome, created_at')
    .single()

  if (error) throw error
  return parseFavorecido(data, userId)
}

export async function atualizarFavorecido(id: number, nome: string): Promise<Favorecido> {
  const trimmedName = nome.trim()
  if (!trimmedName) throw new Error('Informe um nome para o favorecido.')

  const userId = await getAuthenticatedUserId()
  const { data, error } = await getSupabaseClient()
    .from('favorecido')
    .update({ nome: trimmedName })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, user_id, nome, created_at')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Favorecido não encontrado ou sem permissão para edição.')
  return parseFavorecido(data, userId)
}

export async function excluirFavorecido(id: number): Promise<void> {
  const userId = await getAuthenticatedUserId()
  const { data, error } = await getSupabaseClient()
    .from('favorecido')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Favorecido não encontrado ou sem permissão para exclusão.')
}
