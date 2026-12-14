import type { FinanceTransfer, Transaction } from '../@types/api'
import { transactionSections } from './transactionSections'
import { brl } from './format'

export type StatementEntry = Transaction | FinanceTransfer

export const isTransfer = (entry: StatementEntry): entry is FinanceTransfer => 'from_account_id' in entry

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Transferências que a busca encontra: nome das contas, descrição e valor, como nos lançamentos. */
export function searchTransfers(transfers: FinanceTransfer[], query: string, nameOf: (id: number) => string): FinanceTransfer[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return transfers
  return transfers.filter(transfer => {
    const text = fold(['transferencia', nameOf(transfer.from_account_id), nameOf(transfer.to_account_id), transfer.description, brl(transfer.amount), transfer.amount.toFixed(2).replace('.', ',')].join(' | '))
    return words.every(word => text.includes(word))
  })
}

/**
 * Lançamentos e transferências juntos, agrupados por dia (do mais novo ao mais antigo).
 * A lista de lançamentos chega em páginas e a de transferências inteira: enquanto faltarem páginas, as transferências
 * mais antigas que o último lançamento carregado esperam, para não aparecerem fora de ordem nem em dias "vazios".
 */
export function statementSections(items: Transaction[], transfers: FinanceTransfer[], settlementDates: boolean, allLoaded: boolean) {
  const sections = transactionSections(items, settlementDates) as { date: string; data: StatementEntry[] }[]
  const oldest = sections.length ? sections[sections.length - 1].date : null
  const visible = allLoaded ? transfers : oldest ? transfers.filter(transfer => transfer.date >= oldest) : []
  const byDay = new Map(sections.map(section => [section.date, section]))
  for (const transfer of visible) {
    const section = byDay.get(transfer.date) ?? { date: transfer.date, data: [] }
    byDay.set(transfer.date, section)
    section.data.push(transfer)
  }
  return [...byDay.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(section => ({ ...section, data: [...section.data].sort((a, b) => (b.time ?? '').localeCompare(a.time ?? '') || b.id - a.id) }))
}
