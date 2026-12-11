export type TxType = 'receita' | 'despesa'

export type CategoryType = 'income' | 'expense'

export interface Category {
  id: number
  name: string
  type: CategoryType
  is_system: boolean
}

export interface Favorecido {
  id: number
  user_id: string
  nome: string
  created_at: string
}

export const PAYMENT_METHODS = [
  'Pix',
  'Cartão de crédito',
  'Cartão de débito',
  'Dinheiro',
  'Boleto',
  'Transferência',
] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const EXPENSE_CATEGORIES = [
  'Mercado',
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Lazer',
  'Educação',
  'Assinaturas',
  'Compras',
  'Outros',
] as const

export const INCOME_CATEGORIES = ['Salário', 'Freelance', 'Investimentos', 'Reembolso', 'Outros'] as const

export interface Transaction {
  id: string
  description: string
  amount: number
  date: string
  category: string
  categoriaId?: number
  favorecidoId?: number | null
  type: TxType
  payment: PaymentMethod
  paymentMethodId?: number
  source: 'manual' | 'ia'
}

export type NewTransaction = Omit<Transaction, 'id'> & { categoriaId: number }

export interface FutureEntry {
  id: string
  description: string
  amount: number
  date: string
  type: TxType
  recurring: boolean
  category: string
}

export type CardTheme = 'emerald' | 'graphite' | 'pearl'

export interface CreditCard {
  id: string
  name: string
  brand: 'Visa' | 'Mastercard' | 'Elo'
  last4: string
  limit: number
  closingDay: number
  dueDay: number
  theme: CardTheme
  currentSpend: number
}

export interface InstallmentPurchase {
  id: string
  cardId: string
  description: string
  total: number
  count: number
  paid: number
  purchaseDate: string
}

export interface UserProfile {
  name: string
  email: string
  phone: string
  monthlyIncomeGoal: number
  savingsGoal: number
  monthStartDay: number
  notifications: boolean
  weeklySummary: boolean
  aiAutoCategorize: boolean
}

export interface EntryOptions {
  categories: Category[]
  paymentMethodIds: Partial<Record<PaymentMethod, number>>
}

export interface BankAccountSummary {
  openingBalance: number
  accountCount: number
}

export interface BankAccount {
  saldo_inicial: number | null
}

export interface PluggyConnectTokenResponse {
  accessToken: string
}

export interface PluggyItem {
  id: number
  pluggy_item_id: string
  connector_name: string | null
  status: string | null
  last_sync_at: string | null
  created_at: string
}

export interface PluggySyncResult {
  item_id: string
  accounts_imported: number
  accounts_updated: number
  transactions_imported: number
  transactions_updated: number
}

export interface PluggyWebhookPayload {
  event: string
  itemId: string
  [key: string]: unknown
}
