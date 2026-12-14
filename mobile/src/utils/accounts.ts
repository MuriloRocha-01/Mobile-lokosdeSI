import type { AccountKind } from '../@types/api'
import type { IconName } from './categoryIcons'
import { parseAmountText } from './calendarUtils'

export const ACCOUNT_KINDS: { id: AccountKind; label: string; icon: IconName }[] = [
  { id: 'checking', label: 'Conta corrente', icon: 'bank-outline' },
  { id: 'savings', label: 'Poupança', icon: 'piggy-bank-outline' },
  { id: 'cash', label: 'Dinheiro', icon: 'cash' },
  { id: 'wallet', label: 'Carteira digital', icon: 'wallet-outline' },
  { id: 'investment', label: 'Investimentos', icon: 'chart-line' },
]

export const accountKind = (kind: AccountKind) => ACCOUNT_KINDS.find(item => item.id === kind) ?? ACCOUNT_KINDS[0]

/** Valor digitado ("1.234,50", "-200"): vazio vale 0; inválido ou acima do limite do servidor volta null. */
export function parseOpeningBalance(raw: string): number | null {
  const text = raw.trim()
  if (!text) return 0
  const negative = text.startsWith('-') || text.startsWith('−')
  const value = parseAmountText(negative ? text.slice(1) : text)
  if (value === null || value > 20_000_000) return null
  return negative ? -value : value
}
