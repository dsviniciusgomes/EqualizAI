'use client'

<<<<<<< Updated upstream
import { useEffect, useMemo, useState, type FormEvent } from 'react'
=======
<<<<<<< HEAD
import { useEffect, useState, type FormEvent } from 'react'
=======
import { useEffect, useMemo, useState, type FormEvent } from 'react'
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
import { Check, PencilLine } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import { toISODate } from '@/lib/finance/format'
import { loadEntryOptions, type EntryOptions } from '@/lib/finance/entry-options'
import {
  PAYMENT_METHODS,
  type Category,
  type PaymentMethod,
  type TxType,
} from '@/lib/finance/types'
import { Button } from '@/components/ui/button'
import { Field, Panel, PanelHeader, Segmented, SelectInput, TextInput } from './primitives'
import { getSupabaseClient } from '@/lib/supabase'

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function ManualEntryForm() {
  const { addTransaction, today, userId } = useFinance()
  const [type, setType] = useState<TxType>('despesa')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => toISODate(today))
<<<<<<< Updated upstream
=======
<<<<<<< HEAD
  const [categoryId, setCategoryId] = useState('')
=======
>>>>>>> Stashed changes
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState('')
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoriesError, setCategoriesError] = useState('')
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
  const [payment, setPayment] = useState<PaymentMethod>('Pix')
  const [options, setOptions] = useState<EntryOptions>({ categories: [], paymentMethodIds: {} })
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsError, setOptionsError] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

<<<<<<< Updated upstream
  useEffect(() => {
    let active = true

    async function loadCategories() {
      try {
        const supabase = getSupabaseClient()
        const { data: userData, error: userError } = await supabase.auth.getUser()
        if (userError) throw userError
        if (!userData.user) throw new Error('Sua sessão expirou. Entre novamente para carregar as categorias.')

        const { data, error: categoriesQueryError } = await supabase
          .from('categoria')
          .select('id, name, type, is_system')
          .order('is_system', { ascending: false })
          .order('name', { ascending: true })
        if (categoriesQueryError) throw categoriesQueryError

        const loadedCategories = (data ?? []).map((row) => {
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
        })

        if (active) setCategories(loadedCategories)
      } catch (loadError) {
        console.error('Falha ao carregar categorias do usuário:', loadError)
        if (active) {
          setCategoriesError(
            loadError instanceof Error ? loadError.message : 'Não foi possível carregar suas categorias.',
          )
        }
      } finally {
        if (active) setCategoriesLoading(false)
      }
    }

    void loadCategories()
    return () => {
      active = false
    }
  }, [])

  const matchingCategories = useMemo(
    () => categories.filter((category) => category.type === categoryTypeForTransaction(type)),
    [categories, type],
  )

  useEffect(() => {
    if (!matchingCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(matchingCategories[0] ? String(matchingCategories[0].id) : '')
    }
  }, [categoryId, matchingCategories])

  function changeType(next: TxType) {
    setType(next)
    const nextCategory = categories.find((category) => category.type === categoryTypeForTransaction(next))
    setCategoryId(nextCategory ? String(nextCategory.id) : '')
=======
<<<<<<< HEAD
  const categories = options.categories.filter((category) => category.type === type)

  useEffect(() => {
    let active = true
    if (!userId) {
      setOptionsLoading(false)
      return
    }

    setOptionsLoading(true)
    setOptionsError('')
    void loadEntryOptions(userId)
      .then((loaded) => {
        if (!active) return
        setOptions(loaded)
      })
      .catch((loadError: unknown) => {
        if (active) setOptionsError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as opções.')
      })
      .finally(() => {
        if (active) setOptionsLoading(false)
      })

    return () => {
      active = false
    }
  }, [userId])

  useEffect(() => {
    if (!categories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(String(categories[0]?.id ?? ''))
    }
  }, [categories, categoryId])

  function changeType(next: TxType) {
    setType(next)
    const nextCategory = options.categories.find((category) => category.type === next)
    setCategoryId(String(nextCategory?.id ?? ''))
=======
  useEffect(() => {
    let active = true

    async function loadCategories() {
      try {
        const supabase = getSupabaseClient()
        const { data: userData, error: userError } = await supabase.auth.getUser()
        if (userError) throw userError
        if (!userData.user) throw new Error('Sua sessão expirou. Entre novamente para carregar as categorias.')

        const { data, error: categoriesQueryError } = await supabase
          .from('categoria')
          .select('id, name, type, is_system')
          .order('is_system', { ascending: false })
          .order('name', { ascending: true })
        if (categoriesQueryError) throw categoriesQueryError

        const loadedCategories = (data ?? []).map((row) => {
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
        })

        if (active) setCategories(loadedCategories)
      } catch (loadError) {
        console.error('Falha ao carregar categorias do usuário:', loadError)
        if (active) {
          setCategoriesError(
            loadError instanceof Error ? loadError.message : 'Não foi possível carregar suas categorias.',
          )
        }
      } finally {
        if (active) setCategoriesLoading(false)
      }
    }

    void loadCategories()
    return () => {
      active = false
    }
  }, [])

  const matchingCategories = useMemo(
    () => categories.filter((category) => category.type === categoryTypeForTransaction(type)),
    [categories, type],
  )

  useEffect(() => {
    if (!matchingCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(matchingCategories[0] ? String(matchingCategories[0].id) : '')
    }
  }, [categoryId, matchingCategories])

  function changeType(next: TxType) {
    setType(next)
    const nextCategory = categories.find((category) => category.type === categoryTypeForTransaction(next))
    setCategoryId(nextCategory ? String(nextCategory.id) : '')
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = Number(amount.replace(/\./g, '').replace(',', '.'))
    if (!description.trim()) return setError('Informe uma descrição.')
    if (!Number.isFinite(value) || value <= 0) return setError('Informe um valor maior que zero.')
    if (!date) return setError('Informe a data.')
<<<<<<< Updated upstream
=======
<<<<<<< HEAD
    const selectedCategory = categories.find((category) => String(category.id) === categoryId)
    if (!selectedCategory) return setError('Selecione uma categoria.')
    if (options.paymentMethodIds[payment] === undefined) {
      return setError('A forma de pagamento selecionada não está disponível para salvar.')
=======
>>>>>>> Stashed changes
    const selectedCategory = matchingCategories.find((category) => String(category.id) === categoryId)
    if (!selectedCategory) {
      return setError(
        matchingCategories.length
          ? 'Selecione uma categoria para este lançamento.'
          : `Cadastre uma categoria de ${type === 'receita' ? 'receita' : 'despesa'} antes de continuar.`,
      )
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
    }
    setError('')
    setSaving(true)
    try {
      await addTransaction({
        description: description.trim(),
        amount: Math.round(value * 100) / 100,
        date,
        category: selectedCategory.name,
<<<<<<< Updated upstream
        categoriaId: selectedCategory.id,
=======
<<<<<<< HEAD
        categoryId: selectedCategory.id,
=======
        categoriaId: selectedCategory.id,
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
        type,
        payment,
        paymentMethodId: options.paymentMethodIds[payment],
        source: 'manual',
      })
      setDescription('')
      setAmount('')
      setCategoryId('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2200)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o lançamento.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel>
      <PanelHeader
        title="Lançamento manual"
        description="Ideal para lançamentos retroativos e detalhados"
        action={
          <span className="flex size-9 items-center justify-center rounded-xl bg-muted text-foreground/70">
            <PencilLine className="size-[17px]" aria-hidden="true" />
          </span>
        }
      />
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-6" noValidate>
        <Segmented
          label="Tipo de lançamento"
          value={type}
          onChange={changeType}
          options={[
            { value: 'despesa', label: 'Despesa' },
            { value: 'receita', label: 'Receita' },
          ]}
        />

        <Field label="Descrição" htmlFor="m-desc">
          <TextInput
            id="m-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={type === 'despesa' ? 'Ex.: Supermercado' : 'Ex.: Salário'}
          />
        </Field>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Valor (R$)" htmlFor="m-amount">
            <TextInput
              id="m-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
              placeholder="0,00"
              className="tabular"
            />
          </Field>
          <Field label="Data" htmlFor="m-date">
            <TextInput id="m-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Categoria" htmlFor="m-cat">
            <SelectInput
              id="m-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
<<<<<<< Updated upstream
=======
<<<<<<< HEAD
              disabled={optionsLoading || !!optionsError}
            >
              <option value="">Selecione uma categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
=======
>>>>>>> Stashed changes
              disabled={categoriesLoading || !!categoriesError || matchingCategories.length === 0}
            >
              {matchingCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
<<<<<<< Updated upstream
=======
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
              ))}
            </SelectInput>
          </Field>
          <Field label="Forma de pagamento" htmlFor="m-pay">
            <SelectInput
              id="m-pay"
              value={payment}
              onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </SelectInput>
          </Field>
        </div>

        {(categoriesLoading || categoriesError || categories.length === 0 || matchingCategories.length === 0) && (
          <p
            role="status"
            className={categoriesError ? 'text-[13px] text-destructive' : 'text-[13px] text-muted-foreground'}
          >
            {categoriesLoading
              ? 'Carregando suas categorias…'
              : categoriesError
                ? `Não foi possível carregar as categorias: ${categoriesError}`
                : categories.length === 0
                  ? 'Você ainda não tem categorias cadastradas. Cadastre uma categoria antes de criar um lançamento.'
                  : `Você ainda não tem categorias de ${type === 'receita' ? 'receita' : 'despesa'}. Cadastre uma para continuar.`}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-1">
          <p role="status" aria-live="polite" className="text-[13px]">
            {optionsLoading ? (
              <span className="text-muted-foreground">Carregando categorias…</span>
            ) : optionsError ? (
              <span role="alert" className="text-destructive">{optionsError}</span>
            ) : error ? (
              <span className="text-destructive">{error}</span>
            ) : saved ? (
              <span className="flex items-center gap-1.5 text-primary animate-in fade-in">
                <Check className="size-4" aria-hidden="true" /> Lançamento salvo
              </span>
            ) : null}
          </p>
          <Button
            type="submit"
<<<<<<< Updated upstream
            disabled={saving || categoriesLoading || !!categoriesError || matchingCategories.length === 0}
=======
<<<<<<< HEAD
            disabled={saving || optionsLoading || !!optionsError || !categories.length}
=======
            disabled={saving || categoriesLoading || !!categoriesError || matchingCategories.length === 0}
>>>>>>> 778b7a84209ba0dcc2cc285de1f8f48811b00308
>>>>>>> Stashed changes
            className="h-11 rounded-xl px-5"
          >
            {saving ? 'Salvando…' : 'Salvar lançamento'}
          </Button>
        </div>
      </form>
    </Panel>
  )
}
