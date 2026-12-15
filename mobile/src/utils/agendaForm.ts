// Máscaras e leitura dos campos de data e hora da tela "Novo item" (teclado numérico: só se digitam os números).

/** "0730" -> "07:30" (aceita parcial: "073" -> "07:3"). */
export function maskTime(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`
}

/** "07:30" -> "07:30"; qualquer coisa fora de 00:00–23:59 -> null. */
export function parseTime(text: string): string | null {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : null
}

/** "20092026" -> "20/09/2026" (aceita parcial). */
export function maskDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

/** "20/09/2026" -> "2026-09-20"; data que não existe (31/02) ou incompleta -> null. */
export function parseDate(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
  if (!match) return null
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  if (year < 1970 || year > 2100) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Dia da semana como o servidor numera: 0 = segunda ... 6 = domingo. */
export function weekdayOf(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  return (new Date(year, month - 1, day).getDay() + 6) % 7
}

const MONTHS_SHORT = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.']
const WEEKDAYS_SHORT = ['seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.', 'dom.']

export const monthShort = (month: number): string => MONTHS_SHORT[month - 1] ?? ''

/** Quantos dias tem o mês (month de 1 a 12). */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/** "2026-12-15" -> { year: 2026, month: 12, day: 15 }. */
export function splitIso(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day }
}

/** Monta "AAAA-MM-DD"; se o dia não existe no mês (31 em fevereiro), usa o último dia do mês. */
export function joinIso(year: number, month: number, day: number): string {
  const safeDay = Math.min(day, daysInMonth(year, month))
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`
}

/** "Hoje", "Amanhã" ou "15 dez. 2026" (valor da linha "Data"). `today` vem de fora para o teste ser estável. */
export function describeDate(iso: string, today: string): string {
  if (iso === today) return 'Hoje'
  if (iso === nextDayIso(today)) return 'Amanhã'
  const d = splitIso(iso)
  return `${d.day} ${monthShort(d.month)} ${d.year}`
}

function nextDayIso(iso: string): string {
  const { year, month, day } = splitIso(iso)
  const next = new Date(year, month - 1, day + 1)
  return joinIso(next.getFullYear(), next.getMonth() + 1, next.getDate())
}

export type RepeatKind = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'

/** Como cada opção de "Repetir" aparece, com o detalhe que depende do dia escolhido ("ter.", "No dia 15"...). */
export function repeatOptions(iso: string): { id: RepeatKind; label: string; hint?: string }[] {
  const { month, day } = splitIso(iso)
  return [
    { id: 'none', label: 'Nenhum' },
    { id: 'daily', label: 'Diariamente' },
    { id: 'weekly', label: 'Semanalmente', hint: `(${WEEKDAYS_SHORT[weekdayOf(iso)]})` },
    { id: 'monthly', label: 'Mensalmente', hint: `(No dia ${day})` },
    { id: 'yearly', label: 'Anualmente', hint: `(em ${day} de ${monthShort(month)})` },
  ]
}

/** Texto curto da linha "Repetir". */
export function describeRepeatKind(kind: RepeatKind, weekdays: number[]): string {
  if (kind === 'none') return 'Nenhum'
  if (kind === 'daily') return 'Diariamente'
  if (kind === 'weekly') return 'Semanalmente'
  if (kind === 'monthly') return 'Mensalmente'
  if (kind === 'yearly') return 'Anualmente'
  const days = [...weekdays].sort((a, b) => a - b)
  if (days.length === 5 && days.every((d) => d < 5)) return 'Dias úteis'
  if (days.length === 7) return 'Diariamente'
  return days.map((d) => WEEKDAYS_SHORT[d].replace('.', '')).join(', ') || 'Personalizado'
}

/** Traduz a escolha da tela para o que a API guarda (recurrence + recurrence_days; 0 = segunda). */
export function repeatToApi(kind: RepeatKind, weekdays: number[], iso: string): { recurrence: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'; recurrence_days: number[] } {
  if (kind === 'weekly') return { recurrence: 'weekly', recurrence_days: [weekdayOf(iso)] }
  if (kind === 'custom') return { recurrence: 'weekly', recurrence_days: [...weekdays].sort((a, b) => a - b) }
  return { recurrence: kind, recurrence_days: [] }
}
