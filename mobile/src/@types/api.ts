// Formatos que a API do Lokos de S.I (FastAPI no PC) devolve. Os mesmos do app desktop.

export type TransactionType = 'income' | 'expense'

export interface AuthUser {
  id: number
  name: string
  email: string
  is_admin: boolean
}

export interface AuthResult {
  refresh_token?: string | null
  access_token: string
  user: AuthUser
}

export interface TransactionCategory {
  id: number
  name: string
  type: TransactionType
  /** Nome "de significado" ("food", "salary"...) — cada app desenha o seu ícone — ou um emoji, nas categorias criadas pela pessoa. */
  icon: string
  /** "#rrggbb" */
  color: string
  is_default: boolean
}

/** Repetição de uma transação (conta fixa, assinatura...): sem diária/semanal — não fazem sentido pra dinheiro. */
export type TransactionRecurrence = 'none' | 'monthly' | 'yearly'

export interface Transaction {
  status?: 'pending' | 'settled'
  settled_at?: string | null
  installment_number?: number | null
  installment_count?: number | null
  time?: string | null
  payment_method: PaymentMethod | null
  card_id: number | null
  card: FinanceCard | null
  account_id?: number | null
  id: number
  description: string
  amount: number
  /** "2026-09-20" */
  date: string
  type: TransactionType
  category_id: number
  category: TransactionCategory
  recurrence: TransactionRecurrence
  recurrence_until: string | null
  /** Preenchido só nas ocorrências lançadas automaticamente: aponta para a transação-âncora da série. */
  recurrence_parent_id: number | null
}

export interface TransactionPage {
  items: Transaction[]
  total: number
}

/** Uma fatia das despesas do mês (por categoria). */
export interface CategoryShare {
  category_id: number
  name: string
  icon: string
  color: string
  total: number
  /** % do total de despesas do mês. */
  percent: number
}

export interface PeriodTotals {
  income: number
  expense: number
  balance: number
}

export interface FinanceSummary {
  start?: string
  end?: string
  expenses_by_card?: CardShare[]
  month: string
  income: number
  expense: number
  month_balance: number
  /** Saldo ACUMULADO de tudo até o fim do mês (inclui lançamentos de datas futuras dentro do mês). */
  balance: number
  savings_rate: number | null
  /** Variação (%) em relação ao mês anterior; null = o mês anterior não tem base de comparação. */
  income_change: number | null
  expense_change: number | null
  balance_change: number | null
  savings_change: number | null
  previous: PeriodTotals
  transaction_count: number
  expenses_by_category: CategoryShare[]
}

/** GET /finance/cashflow: receitas e despesas de um período qualquer (até 366 dias). */
export interface Cashflow {
  days: { date: string; income: number; expense: number }[]
  start: string
  end: string
  income: number
  expense: number
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type AgendaStatus = 'pendente' | 'concluido' | 'cancelado'

/** Uma linha da agenda. Numa rotina, cada dia em que ela acontece é uma linha (mesmo id, `date` diferente). */
export interface AgendaItem {
  id: number
  title: string
  type: 'tarefa' | 'evento' | 'compromisso'
  /** "2026-09-20": o dia desta ocorrência. */
  date: string
  time: string | null
  status: AgendaStatus
  start_date: string | null
  recurrence: Recurrence
  /** Só em "weekly": 0 = segunda ... 6 = domingo. */
  recurrence_days: number[]
  recurrence_until: string | null
  /** Avisar quantos minutos antes (0 = na hora); null = sem lembrete. */
  reminder_minutes: number | null
}

export type PaymentMethod = 'credit_card' | 'debit_card' | 'cash' | 'pix' | 'meal_voucher'
export type AccountKind = 'checking' | 'savings' | 'cash' | 'wallet' | 'investment'

/** Onde o dinheiro está (conta no banco, dinheiro vivo...). `balance` é o saldo de hoje. */
export interface FinanceAccount {
  id: number
  name: string
  kind: AccountKind
  institution: string
  color: string
  icon: string
  opening_balance: number
  is_default: boolean
  archived: boolean
  balance: number
}

/** Patrimônio líquido: o que está guardado (contas e investimentos) menos o que falta pagar no cartão. */
export interface NetWorth {
  accounts_total: number
  investments_total: number
  debts_total: number
  net_worth: number
  accounts: { id: number; name: string; kind: AccountKind; archived: boolean; balance: number }[]
  debts: { card_id: number; name: string; last_four: string; total: number }[]
}

export interface InvoicePaid { card_id: number; month: string; paid: number; total: number; account_id: number; date: string }

/** Dinheiro que mudou de uma conta sua para outra. Não é receita nem despesa. */
export interface FinanceTransfer {
  id: number
  from_account_id: number
  to_account_id: number
  amount: number
  /** "2026-09-20" */
  date: string
  time: string | null
  description: string
  status: 'pending' | 'settled'
}

export interface TransferInput {
  from_account_id: number
  to_account_id: number
  amount: number
  description?: string
  /** "2026-09-20"; vazio = hoje */
  date?: string
  status?: 'pending' | 'settled'
}

export interface AccountInput {
  name: string
  kind: AccountKind
  institution: string
  opening_balance: number
}

export interface FinanceCard { id: number; name: string; last_four: string; /** conta que paga a fatura */ account_id?: number | null; income?: number; expense?: number; balance?: number }
export interface FinancialProfile { name: string; salary_day: number; bills_day: number; cycle_day: number; photo: string | null }
export interface ProfileInput extends FinancialProfile { card?: { name: string; last_four: string } }
export interface CardShare { card_id: number; name: string; last_four: string; total: number; percent: number }
export interface PlanningData {
  today: string; opening: number
  forecast: { month: string; income: number; expense: number; balance: number }[]
  budgets: { category_id: number; name: string; icon: string; color: string; limit: number | null; spent: number }[]
  cards: { id: number; name: string; last_four: string; account_id?: number | null; closing_day: number | null; due_day: number | null }[]
  invoices: { card_id: number; month: string; due: string; total: number; items: { id: number | null; description: string; date: string; amount: number; projected: boolean; status?: 'pending' | 'settled' }[] }[]
}

export interface SavingsGoal { id: number; name: string; target: number; reserved: number }
export interface FinanceOverview {
  balance: number; reserved: number; available: number
  pending: { income: number; expense: number }
  goals: SavingsGoal[]
  monthly: number; annual: number
  subscriptions: { id: number; name: string; amount: number; recurrence: 'monthly' | 'yearly'; monthly: number; annual: number; starts: string; until: string | null }[]
}

/** Uma conta de um banco conectado (Open Finance). O saldo é o que o banco informou. */
export interface BankAccount { id: string; type: string; subtype: string; name: string; balance: number | null; currency: string }
/** Um banco conectado. `status` vem da Pluggy: UPDATED, UPDATING, WAITING_USER_INPUT, LOGIN_ERROR, OUTDATED... */
export interface BankConnection { id: number; item_id: string; connector_name: string; connector_image: string; status: string; last_updated_at: string | null; accounts: BankAccount[] }
