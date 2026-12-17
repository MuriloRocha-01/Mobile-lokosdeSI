// Lógica pura (sem React Native) do calendário da agenda: agrupar por dia, quantas etiquetas cabem, textos.
// Fica separada das telas para poder ser testada de verdade em Node.
import type { AgendaItem } from '../@types/api'
import { MONTH_NAMES_PT, isoOf } from './calendarUtils'
import { fromIso } from './format'

/** Primeiro e último dia do mês (month0 de 0 a 11): é o período que a tela pede ao servidor. */
export function monthRange(year: number, month0: number): { from: string; to: string } {
  return { from: isoOf(year, month0, 1), to: isoOf(year, month0, new Date(year, month0 + 1, 0).getDate()) }
}

/** Agrupa as ocorrências por dia ("AAAA-MM-DD"); em cada dia, "dia todo" primeiro e depois por hora. */
export function groupByDay(items: AgendaItem[]): Record<string, AgendaItem[]> {
  const days: Record<string, AgendaItem[]> = {}
  for (const item of items) (days[item.date] ??= []).push(item)
  for (const list of Object.values(days)) {
    list.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title, 'pt-BR'))
  }
  return days
}

/**
 * Quantas etiquetas mostrar numa célula que comporta `max`. Passou disso, a última vaga vira "+N" (então mostra
 * `max - 1` etiquetas e `extra` = o resto), para nunca esconder compromisso sem avisar.
 */
export function chipLayout(count: number, max: number): { shown: number; extra: number } {
  if (count <= 0) return { shown: 0, extra: 0 }
  if (max <= 0) return { shown: 0, extra: count }
  if (count <= max) return { shown: count, extra: 0 }
  const shown = Math.max(0, max - 1)
  return { shown, extra: count - shown }
}

/** Cor da etiqueta de cada tipo (o fundo usa a cor com transparência; o texto segue o tema). */
export const TYPE_COLORS: Record<AgendaItem['type'], string> = { tarefa: '#8B7CF6', compromisso: '#4C9AFF', evento: '#FF8A4C' }

/** Etiqueta de feriado: laranja cheio com texto branco, para se distinguir dos compromissos. */
export const HOLIDAY_COLOR = '#D9480F'

const WEEKDAYS_FULL = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

/** "Hoje, quinta-feira, 17 de dezembro" / "Sexta-feira, 25 de dezembro de 2026" (título da folha de um dia). */
export function dayTitle(iso: string, today: string): string {
  const date = fromIso(iso)
  const base = `${WEEKDAYS_FULL[date.getDay()]}, ${date.getDate()} de ${MONTH_NAMES_PT[date.getMonth()].toLowerCase()}`
  return iso === today ? `Hoje · ${base}` : date.getFullYear() === fromIso(today).getFullYear() ? base : `${base} de ${date.getFullYear()}`
}

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

/** "Todo dia", "Seg, Qua e Sex", "Todo mês"... */
export function describeRepeat(item: Pick<AgendaItem, 'recurrence' | 'recurrence_days'>): string {
  if (item.recurrence === 'daily') return 'Todo dia'
  if (item.recurrence === 'monthly') return 'Todo mês'
  if (item.recurrence === 'yearly') return 'Todo ano'
  if (item.recurrence !== 'weekly') return ''
  const days = [...item.recurrence_days].sort((a, b) => a - b)
  if (days.length === 5 && days.every((d) => d < 5)) return 'Dias úteis'
  if (days.length === 7) return 'Todo dia'
  const names = days.map((d) => WEEKDAYS[d])
  return names.length <= 1 ? `Toda ${(names[0] ?? 'semana').toLowerCase()}` : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
}
