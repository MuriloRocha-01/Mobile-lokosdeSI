import type { Transaction } from '../@types/api'
import { paymentLabel } from './payment'
import { brl } from './format'

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Texto onde a busca procura: descrição, categoria, forma de pagamento, cartão e valor ("32,50" ou "R$ 32,50"). */
function haystack(item: Transaction): string {
  return fold([item.description, item.category.name, paymentLabel(item.payment_method), item.card?.name ?? '', brl(item.amount), item.amount.toFixed(2).replace('.', ',')].join(' | '))
}

/** Todas as palavras digitadas precisam aparecer (sem diferenciar acento ou maiúscula). Busca vazia devolve a lista inteira. */
export function searchTransactions(items: Transaction[], query: string): Transaction[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return items
  return items.filter(item => { const text = haystack(item); return words.every(word => text.includes(word)) })
}
