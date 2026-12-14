import type { ReactElement } from 'react'
import { render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ThemeProvider } from '../../src/hooks/useTheme'
import type { FinanceAccount, FinanceTransfer } from '../../src/@types/api'

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }

/** Renderiza uma tela como o app a monta: com tema e área segura. */
export async function renderScreen(element: ReactElement) {
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider>{element}</ThemeProvider></SafeAreaProvider>)
  return screen
}

export const account = (id: number, name: string, balance: number, extra: Partial<FinanceAccount> = {}): FinanceAccount => ({
  id, name, kind: 'checking', institution: '', color: '#6C5CE7', icon: 'bank', opening_balance: 0, is_default: id === 1, archived: false, balance, ...extra,
})

export const transfer = (id: number, from: number, to: number, amount: number, extra: Partial<FinanceTransfer> = {}): FinanceTransfer => ({
  id, from_account_id: from, to_account_id: to, amount, date: '2026-12-14', time: null, description: '', status: 'settled', ...extra,
})
