import type {
  PluggyConnectTokenResponse,
  PluggyItem,
  PluggySyncResult,
} from '@/types/finance'
import { getApiUrl } from '@/lib/api'
import { getSupabaseClient } from '@/services/supabase'

async function getAccessToken() {
  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error) throw new Error(`Não foi possível recuperar a sessão do Supabase: ${error.message}`)
  if (!data.session?.access_token) {
    throw new Error('Sua sessão expirou. Entre novamente para continuar.')
  }
  return data.session.access_token
}

async function authorizedFetch(path: string, init?: RequestInit) {
  const accessToken = await getAccessToken()
  const response = await fetch(getApiUrl(path), {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  })

  if (!response.ok) {
    const body = await response.text()
    let message = `Não foi possível concluir a operação com o Pluggy (HTTP ${response.status}).`
    try {
      const payload: unknown = JSON.parse(body)
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'detail' in payload &&
        typeof payload.detail === 'string'
      ) {
        message = payload.detail
      }
    } catch {
      if (body) message = body
    }
    throw new Error(message)
  }

  return response
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPluggyItem(value: unknown): value is PluggyItem {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.pluggy_item_id === 'string' &&
    (typeof value.connector_name === 'string' || value.connector_name === null) &&
    (typeof value.status === 'string' || value.status === null) &&
    (typeof value.last_sync_at === 'string' || value.last_sync_at === null) &&
    typeof value.created_at === 'string'
  )
}

function isPluggySyncResult(value: unknown): value is PluggySyncResult {
  return (
    isRecord(value) &&
    typeof value.item_id === 'string' &&
    Number.isSafeInteger(value.accounts_imported) &&
    Number.isSafeInteger(value.accounts_updated) &&
    Number.isSafeInteger(value.transactions_imported) &&
    Number.isSafeInteger(value.transactions_updated)
  )
}

export async function createPluggyConnectToken(): Promise<PluggyConnectTokenResponse> {
  const response = await authorizedFetch('/pluggy/connect-token', { method: 'POST' })
  const payload: unknown = await response.json()
  if (!isRecord(payload) || typeof payload.accessToken !== 'string' || !payload.accessToken) {
    throw new Error('A API retornou um token de conexão Pluggy inválido.')
  }
  return { accessToken: payload.accessToken }
}

export async function loadPluggyItems(): Promise<PluggyItem[]> {
  const response = await authorizedFetch('/pluggy/items')
  const payload: unknown = await response.json()
  if (!isRecord(payload) || !Array.isArray(payload.data) || !payload.data.every(isPluggyItem)) {
    throw new Error('A API retornou uma lista de conexões bancárias inválida.')
  }
  return payload.data
}

export async function syncPluggyItem(itemId: string): Promise<PluggySyncResult> {
  const response = await authorizedFetch(`/pluggy/sync/${encodeURIComponent(itemId)}`, {
    method: 'POST',
  })
  const payload: unknown = await response.json()
  if (!isPluggySyncResult(payload)) {
    throw new Error('A API retornou um resultado de sincronização inválido.')
  }
  return payload
}
