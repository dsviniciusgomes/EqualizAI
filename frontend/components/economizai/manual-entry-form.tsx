'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Check, PencilLine } from 'lucide-react'
import { useFinance } from '@/lib/finance/store'
import { toISODate } from '@/lib/finance/format'
import { loadEntryOptions } from '@/services/finance-options'
import {
  PAYMENT_METHODS,
  type Category,
  type EntryOptions,
  type PaymentMethod,
  type TxType,
} from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Panel, PanelHeader, Segmented, SelectInput, TextInput } from './primitives'

function categoryTypeForTransaction(type: TxType): Category['type'] {
  return type === 'receita' ? 'income' : 'expense'
}

export function ManualEntryForm() {
  const { addTransaction, today, favorecidos, favorecidosLoading, favorecidosError } = useFinance()
  const [type, setType] = useState<TxType>('despesa')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => toISODate(today))
  const [categoryId, setCategoryId] = useState('')
  const [favorecidoId, setFavorecidoId] = useState('')
  const [payment, setPayment] = useState<PaymentMethod>('Pix')
  const [options, setOptions] = useState<EntryOptions>({ categories: [], paymentMethodIds: {} })
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoriesError, setCategoriesError] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const matchingCategories = useMemo(
    () => options.categories.filter((category) => category.type === categoryTypeForTransaction(type)),
    [options.categories, type],
  )

  useEffect(() => {
    let active = true
    void loadEntryOptions()
      .then((loaded) => {
        if (active) setOptions(loaded)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setCategoriesError(
            loadError instanceof Error ? loadError.message : 'Não foi possível carregar suas categorias.',
          )
        }
      })
      .finally(() => {
        if (active) setCategoriesLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!matchingCategories.some((category) => String(category.id) === categoryId)) {
      setCategoryId(matchingCategories[0] ? String(matchingCategories[0].id) : '')
    }
  }, [categoryId, matchingCategories])

  function changeType(next: TxType) {
    setType(next)
    const nextCategory = options.categories.find(
      (category) => category.type === categoryTypeForTransaction(next),
    )
    setCategoryId(nextCategory ? String(nextCategory.id) : '')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = Number(amount.replace(/\./g, '').replace(',', '.'))
    if (!description.trim()) return setError('Informe uma descrição.')
    if (!Number.isFinite(value) || value <= 0) return setError('Informe um valor maior que zero.')
    if (!date) return setError('Informe a data.')

    const selectedCategory = matchingCategories.find((category) => String(category.id) === categoryId)
    if (!selectedCategory) {
      return setError(
        matchingCategories.length
          ? 'Selecione uma categoria para este lançamento.'
          : `Cadastre uma categoria de ${type === 'receita' ? 'receita' : 'despesa'} antes de continuar.`,
      )
    }
    const paymentMethodId = options.paymentMethodIds[payment]
    if (paymentMethodId === undefined) {
      return setError('A forma de pagamento selecionada não está disponível para salvar.')
    }
    const selectedFavorecido = favorecidos.find((favorecido) => String(favorecido.id) === favorecidoId)
    if (favorecidoId && !selectedFavorecido) {
      return setError('Selecione um favorecido válido ou escolha "Sem favorecido".')
    }

    setError('')
    setSaving(true)
    try {
      await addTransaction({
        description: description.trim(),
        amount: Math.round(value * 100) / 100,
        date,
        category: selectedCategory.name,
        categoriaId: selectedCategory.id,
        favorecidoId: selectedFavorecido?.id ?? null,
        type,
        payment,
        paymentMethodId,
        source: 'manual',
      })
      setDescription('')
      setAmount('')
      setCategoryId('')
      setFavorecidoId('')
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
              disabled={categoriesLoading || !!categoriesError || matchingCategories.length === 0}
            >
              {matchingCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Forma de pagamento" htmlFor="m-pay">
            <SelectInput
              id="m-pay"
              value={payment}
              onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </SelectInput>
          </Field>
        </div>

        <Field label="Favorecido (opcional)" htmlFor="m-favorecido">
          <SelectInput
            id="m-favorecido"
            value={favorecidoId}
            onChange={(e) => setFavorecidoId(e.target.value)}
            disabled={favorecidosLoading}
          >
            <option value="">Sem favorecido</option>
            {favorecidos.map((favorecido) => (
              <option key={favorecido.id} value={favorecido.id}>{favorecido.nome}</option>
            ))}
          </SelectInput>
        </Field>
        {favorecidosLoading && (
          <p role="status" className="text-[13px] text-muted-foreground">Carregando favorecidos…</p>
        )}
        {favorecidosError && (
          <p role="alert" className="text-[13px] text-destructive">
            Não foi possível carregar favorecidos: {favorecidosError}
          </p>
        )}

        {(categoriesLoading || categoriesError || options.categories.length === 0 || matchingCategories.length === 0) && (
          <p
            role="status"
            className={categoriesError ? 'text-[13px] text-destructive' : 'text-[13px] text-muted-foreground'}
          >
            {categoriesLoading
              ? 'Carregando suas categorias…'
              : categoriesError
                ? `Não foi possível carregar as categorias: ${categoriesError}`
                : options.categories.length === 0
                  ? 'Você ainda não tem categorias cadastradas. Cadastre uma categoria antes de criar um lançamento.'
                  : `Você ainda não tem categorias de ${type === 'receita' ? 'receita' : 'despesa'}. Cadastre uma para continuar.`}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-1">
          <p role="status" aria-live="polite" className="text-[13px]">
            {error ? (
              <span className="text-destructive">{error}</span>
            ) : saved ? (
              <span className="flex items-center gap-1.5 text-primary animate-in fade-in">
                <Check className="size-4" aria-hidden="true" /> Lançamento salvo
              </span>
            ) : null}
          </p>
          <Button
            type="submit"
            disabled={saving || categoriesLoading || !!categoriesError || matchingCategories.length === 0}
            className="h-11 rounded-xl px-5"
          >
            {saving ? 'Salvando…' : 'Salvar lançamento'}
          </Button>
        </div>
      </form>
    </Panel>
  )
}
