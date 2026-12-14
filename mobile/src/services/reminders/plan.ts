// Decide QUANDO cada lembrete da agenda deve tocar. É uma função pura (sem o expo-notifications), para poder ser testada.

/** As linhas que o servidor devolve em GET /agenda?from&to (cada ocorrência de uma rotina já vem como uma linha). */
export interface AgendaRow {
  id: number
  title: string
  /** "2026-09-20": o dia desta ocorrência. */
  date: string
  /** "07:00"; null = o dia todo. */
  time: string | null
  status: 'pendente' | 'concluido' | 'cancelado'
  /** Avisar quantos minutos antes (0 = na hora); null = sem lembrete. */
  reminder_minutes: number | null
}

export interface PlannedReminder {
  /** Identifica o aviso (item + dia), para saber o que já foi agendado. */
  key: string
  title: string
  body: string
  at: Date
}

/** Itens sem horário avisam às 8h (do dia, ou do dia anterior se o lembrete for "1 dia antes"). */
export const ALL_DAY_HOUR = 8

/** "2026-09-20" + "07:00" -> Date no fuso do celular. */
export function localDate(day: string, time: string | null): Date {
  const [year, month, date] = day.split('-').map(Number)
  const [hour, minute] = time ? time.split(':').map(Number) : [ALL_DAY_HOUR, 0]
  return new Date(year, month - 1, date, hour, minute, 0, 0)
}

/** Quando o aviso deve tocar: o horário do item menos a antecedência do lembrete. */
export function fireTime(row: AgendaRow): Date | null {
  if (row.reminder_minutes === null) return null
  const at = localDate(row.date, row.time)
  at.setMinutes(at.getMinutes() - row.reminder_minutes)
  return at
}

/** O texto abaixo do título do aviso: "Agora · 07:00", "Em 10 min · 07:00", "Amanhã às 07:00". */
export function reminderBody(row: AgendaRow): string {
  const minutes = row.reminder_minutes ?? 0
  const when = row.time ?? 'o dia todo'
  if (minutes >= 1440) return row.time ? `Amanhã às ${row.time}` : 'Amanhã (o dia todo)'
  if (!row.time) return 'Hoje (o dia todo)'
  if (minutes === 0) return `Agora · ${when}`
  if (minutes < 60) return `Em ${minutes} min · ${when}`
  const hours = minutes / 60
  return `Em ${hours} ${hours === 1 ? 'hora' : 'horas'} · ${when}`
}

/**
 * Os próximos avisos a agendar: só itens pendentes com lembrete, no futuro, do mais próximo ao mais distante,
 * até o limite do sistema (o iOS guarda no máximo 64 avisos agendados).
 */
export function planReminders(rows: AgendaRow[], now: Date, limit: number): PlannedReminder[] {
  const planned: PlannedReminder[] = []
  for (const row of rows) {
    if (row.status !== 'pendente') continue // feito ou cancelado: não avisa
    const at = fireTime(row)
    if (!at || at.getTime() <= now.getTime() + 5_000) continue // já passou (ou passa em instantes)
    planned.push({ key: `${row.id}|${row.date}`, title: row.title, body: reminderBody(row), at })
  }
  planned.sort((a, b) => a.at.getTime() - b.at.getTime() || a.key.localeCompare(b.key))
  return planned.slice(0, limit)
}

/** Datas financeiras mensais, mantendo saldos e histórico. */
export function planFinancialReminders(profile: { salary_day: number; bills_day: number; cycle_day: number }, now: Date, through: Date): PlannedReminder[] {
  const result: PlannedReminder[] = []
  const events = [
    { key: 'salary', day: profile.salary_day, title: 'Dia de recebimento', body: 'Confira o recebimento e registre a entrada no cartão ou na conta certa.' },
    { key: 'bills', day: profile.bills_day, title: 'Dia de conferir suas contas', body: 'Revise os pagamentos de hoje. Pendências continuam no seu histórico.' },
    { key: 'cycle', day: profile.cycle_day, title: 'Seu novo ciclo começou', body: 'Os totais do período recomeçaram. Seu saldo e histórico continuam guardados.' },
  ]
  for (let month = new Date(now.getFullYear(), now.getMonth(), 1); month <= through; month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
    for (const item of events) {
      if (!Number.isInteger(item.day) || item.day < 1 || item.day > 31) continue
      const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
      const at = new Date(month.getFullYear(), month.getMonth(), Math.min(item.day, last), ALL_DAY_HOUR)
      if (at.getTime() > now.getTime() + 5000 && at <= through) result.push({ key: 'finance|' + item.key + '|' + at.getTime(), title: item.title, body: item.body, at })
    }
  }
  return result.sort((a, b) => a.at.getTime() - b.at.getTime() || a.key.localeCompare(b.key))
}

/** Uma conta a pagar com data certa: lançamento pendente, ocorrência futura de uma conta fixa ou fatura de cartão. */
export interface BillDue {
  /** Identifica a conta + o dia, para não avisar duas vezes. */
  key: string
  title: string
  amount: number
  /** "2026-12-20" */
  date: string
  kind: 'bill' | 'invoice'
}

const BILL_EVE_HOUR = 9
const money = (value: number) => 'R$ ' + Math.abs(value).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/g, '.')

/**
 * Dois avisos por conta: na véspera (9h) e no dia do vencimento (8h). Só o que ainda está no futuro e dentro da janela.
 * As chaves começam com `finance|`, então tocar no aviso abre a tela de Finanças.
 */
export function planBillReminders(bills: BillDue[], now: Date, through: Date): PlannedReminder[] {
  const result: PlannedReminder[] = []
  for (const bill of bills) {
    const due = localDate(bill.date, null)
    const eve = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, BILL_EVE_HOUR)
    const label = bill.kind === 'invoice' ? 'Fatura' : 'Conta'
    const entries = [
      { when: 'eve', at: eve, title: `${label} vence amanhã`, body: `${bill.title} · ${money(bill.amount)}` },
      { when: 'day', at: due, title: `${label} vence hoje`, body: `${bill.title} · ${money(bill.amount)}. Confirme o pagamento depois de pagar.` },
    ]
    for (const entry of entries) {
      if (entry.at.getTime() > now.getTime() + 5000 && entry.at <= through) result.push({ key: `finance|bill|${bill.key}|${entry.when}`, title: entry.title, body: entry.body, at: entry.at })
    }
  }
  return result.sort((a, b) => a.at.getTime() - b.at.getTime() || a.key.localeCompare(b.key))
}
