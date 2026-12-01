'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { PencilLine, Plus, Trash2, X } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import type { Category, CategoryType } from '@/lib/finance/types'
import { Button } from '@/components/ui/button'
import { Badge, Field, PageHeader, Panel, PanelHeader, SelectInput, TextInput } from '../primitives'

function parseCategory(row: { id: unknown; name: unknown; type: unknown; is_system: unknown }): Category {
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

function normalizedName(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase('pt-BR')
}

export function CategoriesView() {
  const [categories, setCategories] = useState<Category[]>([])
  const [userId, setUserId] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState<CategoryType>('expense')
  const [editing, setEditing] = useState<Category | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function loadCategories() {
      try {
        const supabase = getSupabaseClient()
        const { data: userData, error: userError } = await supabase.auth.getUser()
        if (userError) throw userError
        if (!userData.user) throw new Error('Sua sessão expirou. Entre novamente para carregar as categorias.')

        const { data, error: queryError } = await supabase
          .from('categoria')
          .select('id, name, type, is_system')
          .eq('user_id', userData.user.id)
          .order('is_system', { ascending: false })
          .order('name', { ascending: true })
        if (queryError) throw queryError

        const rows = (data ?? []).map((row) => parseCategory(row))
        if (!active) return
        setUserId(userData.user.id)
        setCategories(rows)
      } catch (loadError) {
        console.error('Falha ao carregar categorias do usuário:', loadError)
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar suas categorias.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadCategories()
    return () => {
      active = false
    }
  }, [])

  function resetForm() {
    setName('')
    setType('expense')
    setEditing(null)
  }

  function beginEdit(category: Category) {
    setEditing(category)
    setName(category.name)
    setType(category.type)
    setError('')
    setSuccess('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmedName = name.trim()
    setError('')
    setSuccess('')
    if (!trimmedName) {
      setError('Informe um nome para a categoria.')
      return
    }
    const duplicate = categories.some(
      (category) =>
        category.type === type &&
        normalizedName(category.name) === normalizedName(trimmedName) &&
        category.id !== editing?.id,
    )
    if (duplicate) {
      setError('Já existe uma categoria com este nome e tipo.')
      return
    }

    setSaving(true)
    try {
      const supabase = getSupabaseClient()
      if (editing) {
        const { data, error: updateError } = await supabase
          .from('categoria')
          .update({ name: trimmedName, type })
          .eq('id', editing.id)
          .eq('user_id', userId)
          .eq('is_system', false)
          .select('id, name, type, is_system')
          .maybeSingle()
        if (updateError) throw updateError
        if (!data) throw new Error('Categoria não encontrada ou sem permissão para edição.')

        const updated = parseCategory(data)
        setCategories((current) =>
          current.map((category) => (category.id === updated.id ? updated : category))
            .sort((a, b) => Number(b.is_system) - Number(a.is_system) || a.name.localeCompare(b.name, 'pt-BR')),
        )
        setSuccess('Categoria atualizada.')
      } else {
        const { data, error: insertError } = await supabase
          .from('categoria')
          .insert({ name: trimmedName, type, user_id: userId, is_system: false })
          .select('id, name, type, is_system')
          .single()
        if (insertError) throw insertError

        const created = parseCategory(data)
        setCategories((current) =>
          [...current, created].sort(
            (a, b) => Number(b.is_system) - Number(a.is_system) || a.name.localeCompare(b.name, 'pt-BR'),
          ),
        )
        setSuccess('Categoria criada.')
      }
      resetForm()
    } catch (saveError) {
      console.error('Falha ao salvar categoria:', saveError)
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar a categoria.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(category: Category) {
    if (category.is_system) return
    setDeletingId(category.id)
    setError('')
    setSuccess('')
    try {
      const { data, error: deleteError } = await getSupabaseClient()
        .from('categoria')
        .delete()
        .eq('id', category.id)
        .eq('user_id', userId)
        .eq('is_system', false)
        .select('id')
        .maybeSingle()
      if (deleteError) throw deleteError
      if (!data) throw new Error('Categoria não encontrada ou sem permissão para exclusão.')
      setCategories((current) => current.filter((item) => item.id !== category.id))
      setSuccess('Categoria excluída.')
    } catch (deleteError) {
      console.error('Falha ao excluir categoria:', deleteError)
      setError(deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir a categoria.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Categorias"
        title="Organize suas categorias"
        description="As categorias padrão são fixas. Você pode criar, editar e excluir suas categorias particulares."
      />

      <Panel>
        <PanelHeader
          title={editing ? 'Editar categoria' : 'Nova categoria'}
          description={
            editing
              ? 'Altere o nome ou o tipo da categoria particular.'
              : 'Crie uma categoria para organizar seus lançamentos.'
          }
        />
        <form
          onSubmit={handleSubmit}
          className="grid gap-5 p-6 sm:grid-cols-[1fr_180px_auto] sm:items-end"
        >
          <Field label="Nome" htmlFor="category-name">
            <TextInput
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Viagens"
              disabled={loading || saving}
            />
          </Field>
          <Field label="Tipo" htmlFor="category-type">
            <SelectInput
              id="category-type"
              value={type}
              onChange={(event) => setType(event.target.value as CategoryType)}
              disabled={loading || saving}
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </SelectInput>
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={loading || saving || !userId} className="h-11 rounded-xl px-4">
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
        <PanelHeader title="Categorias cadastradas" description="As categorias padrão aparecem primeiro." />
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
              Carregando categorias…
            </li>
          )}
          {!loading && !error && !categories.length && (
            <li className="py-10 text-center text-sm text-muted-foreground">Nenhuma categoria encontrada.</li>
          )}
          {!loading && categories.map((category) => (
            <li key={category.id} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-muted/50">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{category.name}</span>
                  {category.is_system && <Badge tone="neutral">Padrão</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {category.type === 'income' ? 'Receita' : 'Despesa'}
                  {category.is_system && ' · Categoria base fixa'}
                </p>
              </div>
              {!category.is_system && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => beginEdit(category)}
                    disabled={saving || deletingId !== null}
                    aria-label={`Editar categoria ${category.name}`}
                    className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    <PencilLine className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(category)}
                    disabled={saving || deletingId !== null}
                    aria-label={`Excluir categoria ${category.name}`}
                    className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-danger-soft hover:text-destructive disabled:opacity-50"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
