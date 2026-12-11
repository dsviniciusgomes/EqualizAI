'use client'

import { useCallback, useEffect, useState } from 'react'
import { Building2, RefreshCw } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import {
  createPluggyConnectToken,
  loadPluggyItems,
  syncPluggyItem,
} from '@/services/pluggy'
import type { PluggyItem, PluggySyncResult } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Badge, Panel, PanelHeader } from './primitives'
import { PluggyConnectWidget } from './pluggy-connect-widget'

function syncSummary(result: PluggySyncResult) {
  const accounts = result.accounts_imported + result.accounts_updated
  const transactions = result.transactions_imported + result.transactions_updated
  return `${accounts} ${accounts === 1 ? 'conta' : 'contas'} (${result.accounts_imported} novas, ${
    result.accounts_updated
  } atualizadas) e ${transactions} ${
    transactions === 1 ? 'lançamento' : 'lançamentos'
  } (${result.transactions_imported} novos, ${result.transactions_updated} atualizados).`
}

function formatSyncDate(value: string | null) {
  if (!value) return 'Ainda não sincronizado'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Data de sincronização indisponível'
  return `Última sincronização: ${new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)}`
}

function statusTone(status: string | null): 'neutral' | 'success' | 'danger' {
  if (status?.toLowerCase() === 'updated') return 'success'
  if (status?.toLowerCase() === 'error') return 'danger'
  return 'neutral'
}

export function PluggyConnectionsCard() {
  const { refreshFinancialData } = useFinance()
  const [items, setItems] = useState<PluggyItem[]>([])
  const [itemsLoading, setItemsLoading] = useState(true)
  const [itemsError, setItemsError] = useState('')
  const [connectToken, setConnectToken] = useState('')
  const [connectLoading, setConnectLoading] = useState(false)
  const [syncingItemId, setSyncingItemId] = useState('')
  const [pendingSyncItemId, setPendingSyncItemId] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const refreshItems = useCallback(async () => {
    setItemsLoading(true)
    setItemsError('')
    try {
      setItems(await loadPluggyItems())
    } catch (loadError) {
      const message =
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar as conexões bancárias.'
      setItemsError(message)
      throw loadError
    } finally {
      setItemsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    setItemsLoading(true)
    void loadPluggyItems()
      .then((loadedItems) => {
        if (active) {
          setItems(loadedItems)
          setItemsError('')
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setItemsError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar as conexões bancárias.',
          )
        }
      })
      .finally(() => {
        if (active) setItemsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function connectBank() {
    setConnectLoading(true)
    setError('')
    setFeedback('')
    try {
      const result = await createPluggyConnectToken()
      setConnectToken(result.accessToken)
    } catch (connectError) {
      setError(
        connectError instanceof Error
          ? connectError.message
          : 'Não foi possível iniciar a conexão com o banco.',
      )
    } finally {
      setConnectLoading(false)
    }
  }

  async function synchronize(itemId: string) {
    setSyncingItemId(itemId)
    setPendingSyncItemId(itemId)
    setError('')
    setFeedback('')
    try {
      const result = await syncPluggyItem(itemId)
      setPendingSyncItemId('')
      setFeedback(syncSummary(result))

      const [financeResult, itemsResult] = await Promise.allSettled([
        refreshFinancialData(),
        refreshItems(),
      ])
      if (financeResult.status === 'rejected') {
        setError(
          'A sincronização terminou, mas não foi possível atualizar lançamentos e saldos na tela. Sincronize novamente para tentar atualizar os dados.',
        )
        console.error('Falha ao atualizar dados após sincronização Pluggy:', financeResult.reason)
      }
      if (itemsResult.status === 'rejected') {
        console.error('Falha ao atualizar lista de conexões Pluggy:', itemsResult.reason)
      }
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : 'Não foi possível sincronizar esta conexão bancária.',
      )
    } finally {
      setSyncingItemId('')
    }
  }

  async function handleWidgetSuccess(itemId: string) {
    if (!itemId) {
      setError('O Pluggy não retornou o identificador da conexão.')
      setConnectToken('')
      return
    }
    setConnectToken('')
    await synchronize(itemId)
  }

  return (
    <Panel>
      <PanelHeader
        title="Conexões bancárias"
        description="Conecte suas contas para importar e atualizar lançamentos automaticamente."
      />
      <div className="flex flex-col gap-5 p-6 pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Seus dados são sincronizados com segurança e vinculados somente à sua conta.
          </p>
          <Button
            type="button"
            onClick={connectBank}
            disabled={connectLoading || Boolean(connectToken) || Boolean(syncingItemId)}
            className="h-10 rounded-xl px-4"
          >
            <Building2 className="size-4" aria-hidden="true" />
            {connectLoading ? 'Preparando conexão…' : 'Conectar banco'}
          </Button>
        </div>

        {connectToken && (
          <div className="rounded-xl border border-border/70 bg-muted/40 p-4">
            <PluggyConnectWidget
              connectToken={connectToken}
              onSuccess={handleWidgetSuccess}
              onError={(message) => {
                setError(`Falha na conexão com o banco: ${message}`)
                setConnectToken('')
              }}
              onClose={() => setConnectToken('')}
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {feedback && (
          <p role="status" aria-live="polite" className="text-sm text-primary">
            {feedback}
          </p>
        )}

        <div className="border-t border-border/70 pt-4">
          <h3 className="text-sm font-semibold">Bancos conectados</h3>
          {itemsLoading ? (
            <p role="status" className="py-6 text-center text-sm text-muted-foreground">
              Carregando conexões bancárias…
            </p>
          ) : itemsError ? (
            <div className="flex flex-col items-start gap-3 py-5">
              <p role="alert" className="text-sm text-destructive">
                {itemsError}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refreshItems().catch((loadError) => {
                  console.error('Falha ao carregar conexões bancárias:', loadError)
                })}
                disabled={itemsLoading}
              >
                Tentar novamente
              </Button>
            </div>
          ) : !items.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum banco conectado. Use “Conectar banco” para começar.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border/70">
              {items.map((item) => (
                <li
                  key={item.pluggy_item_id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <Building2 className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {item.connector_name || 'Instituição financeira'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatSyncDate(item.last_sync_at)}
                      </p>
                    </div>
                    {item.status && (
                      <Badge tone={statusTone(item.status)} className="capitalize">
                        {item.status.replaceAll('_', ' ').toLowerCase()}
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void synchronize(item.pluggy_item_id)}
                    disabled={Boolean(syncingItemId) || connectLoading}
                    className="h-9 rounded-xl px-3 sm:ml-auto"
                  >
                    <RefreshCw
                      className={`size-4 ${syncingItemId === item.pluggy_item_id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {syncingItemId === item.pluggy_item_id ? 'Sincronizando…' : 'Sincronizar agora'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {pendingSyncItemId && !items.some((item) => item.pluggy_item_id === pendingSyncItemId) && (
          <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Banco conectado, mas a sincronização não foi concluída.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void synchronize(pendingSyncItemId)}
              disabled={Boolean(syncingItemId)}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Tentar sincronizar novamente
            </Button>
          </div>
        )}
      </div>
    </Panel>
  )
}
