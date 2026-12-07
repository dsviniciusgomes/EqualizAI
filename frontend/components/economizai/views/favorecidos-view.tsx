'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { PencilLine, Plus, Trash2, X } from 'lucide-react'
import {
  atualizarFavorecido,
  criarFavorecido,
  excluirFavorecido,
  listarFavorecidos,
} from '@/services/favorecidos'
import { useFinance } from '@/lib/finance/store'
import type { Favorecido } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, PageHeader, Panel, PanelHeader, TextInput } from '../primitives'

function normalizedName(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase('pt-BR')
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message
  }
  return fallback
}

export function FavorecidosView() {
  const { refreshFavorecidos } = useFinance()
  const [favorecidos, setFavorecidos] = useState<Favorecido[]>([])
  const [nome, setNome] = useState('')
  const [editing, setEditing] = useState<Favorecido | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function loadFavorecidos() {
      try {
        const rows = await listarFavorecidos()
        if (active) setFavorecidos(rows)
      } catch (loadError) {
        console.error('Falha ao carregar favorecidos:', loadError)
        if (active) {
          setError(errorMessage(loadError, 'Não foi possível carregar seus favorecidos.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadFavorecidos()
    return () => {
      active = false
    }
  }, [])

  function resetForm() {
    setNome('')
    setEditing(null)
  }

  function beginEdit(favorecido: Favorecido) {
    setEditing(favorecido)
    setNome(favorecido.nome)
    setError('')
    setSuccess('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmedName = nome.trim()
    setError('')
    setSuccess('')
    if (!trimmedName) {
      setError('Informe um nome para o favorecido.')
      return
    }
    if (
      favorecidos.some(
        (favorecido) =>
          normalizedName(favorecido.nome) === normalizedName(trimmedName) &&
          favorecido.id !== editing?.id,
      )
    ) {
      setError('Já existe um favorecido com este nome.')
      return
    }

    setSaving(true)
    try {
      const saved = editing
        ? await atualizarFavorecido(editing.id, trimmedName)
        : await criarFavorecido(trimmedName)
      setFavorecidos((current) =>
        [...current.filter((favorecido) => favorecido.id !== saved.id), saved]
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
      )
      void refreshFavorecidos().catch((refreshError: unknown) => {
        console.error('Falha ao atualizar favorecidos no contexto financeiro:', refreshError)
        setError(errorMessage(refreshError, 'Não foi possível atualizar a lista de favorecidos.'))
        setSuccess('')
      })
      setSuccess(editing ? 'Favorecido atualizado.' : 'Favorecido criado.')
      resetForm()
    } catch (saveError) {
      console.error('Falha ao salvar favorecido:', saveError)
      setError(errorMessage(saveError, 'Não foi possível salvar o favorecido.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(favorecido: Favorecido) {
    setDeletingId(favorecido.id)
    setError('')
    setSuccess('')
    try {
      await excluirFavorecido(favorecido.id)
      setFavorecidos((current) => current.filter((item) => item.id !== favorecido.id))
      void refreshFavorecidos().catch((refreshError: unknown) => {
        console.error('Falha ao atualizar favorecidos no contexto financeiro:', refreshError)
        setError(errorMessage(refreshError, 'Não foi possível atualizar a lista de favorecidos.'))
        setSuccess('')
      })
      if (editing?.id === favorecido.id) resetForm()
      setSuccess('Favorecido excluído.')
    } catch (deleteError) {
      console.error('Falha ao excluir favorecido:', deleteError)
      setError(errorMessage(deleteError, 'Não foi possível excluir o favorecido.'))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Favorecidos"
        title="Organize seus favorecidos"
        description="Cadastre as pessoas e empresas relacionadas às suas movimentações."
      />

      <Panel>
        <PanelHeader
          title={editing ? 'Editar favorecido' : 'Novo favorecido'}
          description={editing ? 'Atualize o nome do favorecido.' : 'Adicione um favorecido à sua lista.'}
        />
        <form onSubmit={handleSubmit} className="grid gap-5 p-6 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Nome" htmlFor="favorecido-name">
            <TextInput
              id="favorecido-name"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              placeholder="Ex.: Mercado Central"
              disabled={loading || saving}
              maxLength={120}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={loading || saving} className="h-11 rounded-xl px-4">
              <Plus className="size-4" aria-hidden="true" />
              {saving ? 'Salvando…' : editing ? 'Salvar' : 'Criar'}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                disabled={saving}
                className="h-11 rounded-xl px-3"
                aria-label="Cancelar edição"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
      </Panel>

      <Panel>
        <PanelHeader title="Favorecidos cadastrados" description="Sua lista particular de favorecidos." />
        {(error || success) && (
          <p
            role={error ? 'alert' : 'status'}
            className={`px-6 pt-4 text-sm ${error ? 'text-destructive' : 'text-primary'}`}
          >
            {error || success}
          </p>
        )}
        <ul className="flex flex-col p-3">
          {loading && (
            <li role="status" className="py-10 text-center text-sm text-muted-foreground">
              Carregando favorecidos…
            </li>
          )}
          {!loading && !error && !favorecidos.length && (
            <li className="py-10 text-center text-sm text-muted-foreground">
              Você ainda não cadastrou favorecidos. Adicione um acima para começar.
            </li>
          )}
          {!loading && favorecidos.map((favorecido) => (
            <li key={favorecido.id} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-muted/50">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{favorecido.nome}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => beginEdit(favorecido)}
                  disabled={saving || deletingId !== null}
                  aria-label={`Editar favorecido ${favorecido.nome}`}
                  className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  <PencilLine className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(favorecido)}
                  disabled={saving || deletingId !== null}
                  aria-label={`Excluir favorecido ${favorecido.nome}`}
                  className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-danger-soft hover:text-destructive disabled:opacity-50"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
