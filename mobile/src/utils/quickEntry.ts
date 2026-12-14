import type { PaymentMethod, TransactionCategory, TransactionType } from '../@types/api'
import { MAX_AMOUNT } from './limits'

export interface QuickEntry {
  amount: number | null
  type: TransactionType
  method: PaymentMethod | null
  categoryId: number | null
  /** Texto que sobra sem valor, forma de pagamento e datas ("almoço"). */
  description: string
  /** `hoje`, `ontem` ou `anteontem` quando a pessoa disse; senão null (o app usa hoje). */
  dayOffset: 0 | 1 | 2 | null
}

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const INCOME_WORDS = ['recebi', 'ganhei', 'salario', 'freela', 'freelance', 'receita', 'rendimento', 'reembolso', 'deposito', 'depositaram', 'pagamento recebido']
// Palavras do dia a dia → "significado" do ícone das categorias padrão (food, transport...).
const ICON_WORDS: Record<string, string[]> = {
  food: ['almoco', 'jantar', 'janta', 'lanche', 'cafe', 'mercado', 'supermercado', 'padaria', 'restaurante', 'ifood', 'pizza', 'hamburguer', 'comida', 'feira', 'acai'],
  transport: ['uber', '99', 'onibus', 'metro', 'gasolina', 'combustivel', 'estacionamento', 'pedagio', 'taxi', 'passagem', 'trem'],
  subscriptions: ['netflix', 'spotify', 'assinatura', 'youtube', 'prime', 'disney', 'hbo', 'icloud'],
  education: ['curso', 'faculdade', 'escola', 'livro', 'mensalidade', 'udemy', 'aula'],
  leisure: ['cinema', 'bar', 'show', 'jogo', 'viagem', 'festa', 'balada', 'parque', 'passeio'],
  health: ['farmacia', 'remedio', 'consulta', 'medico', 'dentista', 'exame', 'hospital', 'academia'],
  salary: ['salario'],
  freelance: ['freela', 'freelance'],
}
const METHODS: { id: PaymentMethod; words: string[] }[] = [
  { id: 'pix', words: ['pix'] },
  { id: 'credit_card', words: ['credito', 'cartao de credito', 'cartao'] },
  { id: 'debit_card', words: ['debito'] },
  { id: 'cash', words: ['dinheiro', 'especie'] },
  { id: 'meal_voucher', words: ['vale alimentacao', 'vale refeicao', 'vale', 'vr', 'va'] },
]
const NUMBER = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|conto|contos|pila|pilas))?/

function toNumber(token: string): number | null {
  let text = token
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '')
  const value = Number(text)
  return Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT ? Math.round(value * 100) / 100 : null
}

/** Entende frases como "almoço 32 pix", "uber 18,50 ontem", "recebi 1.500 salário". Não chama servidor nem IA: só regras simples. */
export function parseQuickEntry(input: string, categories: TransactionCategory[]): QuickEntry {
  const original = input.trim()
  let rest = ` ${fold(original)} `

  let amount: number | null = null
  const found = NUMBER.exec(rest)
  if (found) { amount = toNumber(found[1]); if (amount !== null) rest = rest.replace(found[0], ' ') }

  let dayOffset: QuickEntry['dayOffset'] = null
  for (const [word, offset] of [['anteontem', 2], ['ontem', 1], ['hoje', 0]] as const) {
    if (rest.includes(` ${word} `)) { dayOffset = offset; rest = rest.replace(` ${word} `, ' ') }
  }

  let method: PaymentMethod | null = null
  for (const { id, words } of METHODS) {
    const hit = words.find(word => rest.includes(` ${word} `))
    if (hit) { method = id; rest = rest.replace(` ${hit} `, ' '); break }
  }

  const type: TransactionType = INCOME_WORDS.some(word => rest.includes(word)) || /^\s*\+/.test(original) ? 'income' : 'expense'

  // Categoria: nome da categoria dito no texto, ou palavra do dia a dia ligada ao ícone dela.
  const ofType = categories.filter(category => category.type === type)
  let categoryId = ofType.find(category => fold(category.name).split(/[\s/]+/).some(part => part.length > 3 && rest.includes(` ${part}`)))?.id ?? null
  if (categoryId === null) {
    for (const category of ofType) {
      const words = ICON_WORDS[category.icon]
      if (words?.some(word => rest.includes(` ${word} `) || rest.includes(` ${word}s `))) { categoryId = category.id; break }
    }
  }

  // Descrição: o texto original sem o valor, a forma de pagamento e o dia (mantém acentos e maiúsculas).
  const description = original
    .replace(/^\s*[+-]\s*/, '')
    .replace(/r\$\s*\d[\d.,]*/i, ' ')
    .replace(new RegExp(`\\b${NUMBER.source.replace('(?:r\\$\\s*)?', '')}`, 'i'), ' ')
    .replace(/\b(anteontem|ontem|hoje|pix|d[eé]bito|cr[eé]dito|dinheiro|cart[aã]o( de cr[eé]dito)?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return { amount, type, method, categoryId, description, dayOffset }
}
