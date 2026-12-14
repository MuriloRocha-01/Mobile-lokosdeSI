import { addDays } from '../../utils/format'
import type { BillDue } from './plan'

// Junta, sem depender do servidor novo, tudo o que vence nos próximos dias. Função pura: o index.ts busca os dados e chama aqui.

export interface PendingRow { id: number; description: string; amount: number; date: string; type: 'income' | 'expense'; status?: 'pending' | 'settled'; recurrence_parent_id?: number | null }
export interface FixedBill { id: number; name: string; amount: number; recurrence: 'monthly' | 'yearly'; starts: string; until: string | null }
export interface InvoiceRow { card_id: number; month: string; due: string; total: number; items: { status?: 'pending' | 'settled' }[] }

const pad = (n: number) => String(n).padStart(2, '0')
const daysIn = (year: number, month1: number) => new Date(year, month1, 0).getDate()

/** Datas em que uma conta fixa cai entre `from` e `to` (inclusive). Mês curto usa o último dia ("dia 31" vence 30/04). */
export function fixedBillDates(bill: FixedBill, from: string, to: string): string[] {
  const [startYear, startMonth, startDay] = bill.starts.split('-').map(Number)
  const dates: string[] = []
  const [fromYear, fromMonth] = from.split('-').map(Number)
  const [toYear, toMonth] = to.split('-').map(Number)
  for (let year = fromYear, month = fromMonth; year < toYear || (year === toYear && month <= toMonth); month === 12 ? (year++, month = 1) : month++) {
    if (bill.recurrence === 'yearly' && month !== startMonth) continue
    const day = `${year}-${pad(month)}-${pad(Math.min(startDay, daysIn(year, month)))}`
    if (day < bill.starts || day < from || day > to || (bill.until && day > bill.until)) continue
    dates.push(day)
  }
  return dates
}

export function collectBills(input: { today: string; windowDays: number; pending: PendingRow[]; fixed: FixedBill[]; invoices: InvoiceRow[] }): BillDue[] {
  const { today, windowDays, pending, fixed, invoices } = input
  const to = addDays(today, windowDays)
  const bills: BillDue[] = []
  const covered = new Set<string>() // `${conta fixa}|${dia}` já existente como lançamento pendente
  for (const row of pending) {
    if (row.type !== 'expense' || row.status !== 'pending' || row.date < today || row.date > to) continue
    bills.push({ key: `tx${row.id}|${row.date}`, title: row.description, amount: row.amount, date: row.date, kind: 'bill' })
    covered.add(`${row.recurrence_parent_id ?? row.id}|${row.date}`)
  }
  for (const bill of fixed) {
    for (const date of fixedBillDates(bill, today, to)) {
      if (covered.has(`${bill.id}|${date}`)) continue
      bills.push({ key: `fix${bill.id}|${date}`, title: bill.name, amount: bill.amount, date, kind: 'bill' })
    }
  }
  for (const invoice of invoices) {
    if (invoice.due < today || invoice.due > to || invoice.total <= 0 || !invoice.items.some(item => item.status !== 'settled')) continue
    bills.push({ key: `inv${invoice.card_id}|${invoice.month}`, title: 'Fatura do cartão', amount: invoice.total, date: invoice.due, kind: 'invoice' })
  }
  return bills.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

/** Quantos dias faltam de `today` até `date` (0 = hoje, negativo = já passou). */
export function daysUntil(date: string, today: string): number {
  const at = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
  return Math.round((at(date) - at(today)) / 86_400_000)
}

/** "hoje", "amanhã", "em 6 dias". */
export function dueIn(date: string, today: string): string {
  const days = daysUntil(date, today)
  return days <= 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`
}
