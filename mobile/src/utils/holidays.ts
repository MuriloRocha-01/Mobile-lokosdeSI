// Feriados do Brasil calculados no aparelho (sem internet e para qualquer ano): os fixos e os que dependem da Páscoa.
// Lógica pura (sem React Native), testada em Node. Não inclui feriados estaduais e municipais (variam por cidade).
import { isoOf } from './calendarUtils'

export type HolidayKind = 'nacional' | 'facultativo' | 'comemorativo'

export interface Holiday {
  /** "AAAA-MM-DD" */
  date: string
  name: string
  /** Nome curto para a etiqueta estreita do calendário; sem ele, usa `name`. */
  short?: string
  kind: HolidayKind
}

export const HOLIDAY_KIND_LABEL: Record<HolidayKind, string> = {
  nacional: 'Feriado nacional',
  facultativo: 'Ponto facultativo',
  comemorativo: 'Data comemorativa',
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher): { month0, day }. */
export function easterSunday(year: number): { month0: number; day: number } {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return { month0: month - 1, day }
}

/** Os feriados de um ano, em ordem de data. */
export function holidaysOfYear(year: number): Holiday[] {
  const easter = easterSunday(year)
  // `new Date(ano, mês, dia + n)` anda os dias certos mesmo passando de mês.
  const fromEaster = (offset: number): string => {
    const date = new Date(year, easter.month0, easter.day + offset)
    return isoOf(date.getFullYear(), date.getMonth(), date.getDate())
  }
  const fixed = (month: number, day: number) => isoOf(year, month - 1, day)
  const list: Holiday[] = [
    { date: fixed(1, 1), name: 'Confraternização Universal', short: 'Ano Novo', kind: 'nacional' },
    { date: fromEaster(-48), name: 'Carnaval', kind: 'facultativo' },
    { date: fromEaster(-47), name: 'Carnaval', kind: 'facultativo' },
    { date: fromEaster(-2), name: 'Sexta-feira Santa', short: 'Sexta Santa', kind: 'nacional' },
    { date: fromEaster(0), name: 'Páscoa', kind: 'comemorativo' },
    { date: fixed(4, 21), name: 'Tiradentes', kind: 'nacional' },
    { date: fixed(5, 1), name: 'Dia do Trabalho', kind: 'nacional' },
    { date: fromEaster(60), name: 'Corpus Christi', kind: 'facultativo' },
    { date: fixed(9, 7), name: 'Independência do Brasil', short: 'Independência', kind: 'nacional' },
    { date: fixed(10, 12), name: 'Nossa Senhora Aparecida', short: 'Aparecida', kind: 'nacional' },
    { date: fixed(11, 2), name: 'Finados', kind: 'nacional' },
    { date: fixed(11, 15), name: 'Proclamação da República', short: 'República', kind: 'nacional' },
    { date: fixed(11, 20), name: 'Consciência Negra', short: 'Consciência', kind: 'nacional' }, // feriado nacional desde 2024 (Lei 14.759/2023)
    { date: fixed(12, 25), name: 'Natal', kind: 'nacional' },
  ]
  // A Consciência Negra só é nacional a partir de 2024; antes disso era data comemorativa.
  return list.map((h) => (h.name === 'Consciência Negra' && year < 2024 ? { ...h, kind: 'comemorativo' as const } : h)).sort((a, b) => a.date.localeCompare(b.date))
}

/** Os feriados entre dois dias (inclusive), agrupados por dia. Funciona atravessando a virada de ano. */
export function holidaysByDay(from: string, to: string): Record<string, Holiday[]> {
  const days: Record<string, Holiday[]> = {}
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    for (const holiday of holidaysOfYear(year)) {
      if (holiday.date >= from && holiday.date <= to) (days[holiday.date] ??= []).push(holiday)
    }
  }
  return days
}
