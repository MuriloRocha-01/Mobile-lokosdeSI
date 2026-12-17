import { useState } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { HOLIDAY_COLOR, TYPE_COLORS, chipLayout } from '../utils/agendaCalendar'
import type { Holiday } from '../utils/holidays'
import { MONTH_NAMES_PT, WEEKDAY_INITIALS, monthGrid } from '../utils/calendarUtils'
import { tap } from '../utils/haptics'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { AgendaItem } from '../@types/api'

const DAY_NUMBER_HEIGHT = 30
const CHIP_HEIGHT = 20
const CHIP_GAP = 3

interface Props {
  year: number
  /** 0 a 11 */
  month0: number
  byDay: Record<string, AgendaItem[]>
  /** Feriados por dia; vazio = não mostrar. */
  holidays: Record<string, Holiday[]>
  today: string
  onSelectDay: (iso: string) => void
}

/** O mês numa grade (domingo a sábado): cada compromisso aparece como uma etiqueta no dia marcado; tocar no dia abre a lista dele. */
export function MonthCalendar({ year, month0, byDay, holidays, today, onSelectDay }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const [rowHeight, setRowHeight] = useState(0)
  const weeks = monthGrid(year, month0)
  // Quantas etiquetas cabem numa célula depende da altura que a tela dá ao calendário.
  const max = rowHeight > 0 ? Math.max(1, Math.floor((rowHeight - DAY_NUMBER_HEIGHT) / (CHIP_HEIGHT + CHIP_GAP))) : 1

  return (
    <View style={styles.wrap}>
      <View style={styles.weekdays}>
        {WEEKDAY_INITIALS.map((initial, index) => (
          <Text key={index} style={styles.weekday} accessibilityElementsHidden importantForAccessibility="no">
            {initial}
          </Text>
        ))}
      </View>
      <View style={styles.grid} onLayout={(event: LayoutChangeEvent) => setRowHeight(event.nativeEvent.layout.height / 6)}>
        {weeks.map((week, row) => (
          <View key={row} style={styles.week}>
            {week.map((iso, column) => {
              if (!iso) return <View key={column} style={styles.cell} />
              const items = byDay[iso] ?? []
              const off = holidays[iso] ?? []
              // Feriados primeiro, depois os compromissos; os dois dividem as vagas da célula.
              const { shown, extra } = chipLayout(off.length + items.length, max)
              const shownHolidays = off.slice(0, shown)
              const shownItems = items.slice(0, Math.max(0, shown - shownHolidays.length))
              const isToday = iso === today
              const day = Number(iso.slice(8))
              const label = `${day} de ${MONTH_NAMES_PT[month0].toLowerCase()}${isToday ? ', hoje' : ''}${off.length ? `, ${off.map((h) => h.name).join(' e ')}` : ''}, ${items.length === 0 ? 'nada marcado' : items.length === 1 ? '1 compromisso' : `${items.length} compromissos`}`
              return (
                <Pressable
                  key={column}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => {
                    tap()
                    onSelectDay(iso)
                  }}
                  style={({ pressed }) => [styles.cell, (column === 0 || column === 6) && styles.weekend, pressed && { opacity: 0.6 }]}
                >
                  <View style={[styles.number, isToday && styles.numberToday]}>
                    <Text style={[styles.numberText, isToday && styles.numberTodayText]}>{day}</Text>
                  </View>
                  {shownHolidays.map((holiday) => (
                    <View key={holiday.name} style={[styles.chip, { backgroundColor: HOLIDAY_COLOR }]}>
                      <Text style={[styles.chipText, styles.holidayText]} numberOfLines={1}>
                        {holiday.short ?? holiday.name}
                      </Text>
                    </View>
                  ))}
                  {shownItems.map((item) => {
                    const done = item.status === 'concluido'
                    return (
                      <View key={`${item.id}-${item.date}`} style={[styles.chip, { backgroundColor: `${TYPE_COLORS[item.type]}44` }, done && { opacity: 0.45 }]}>
                        <Text style={[styles.chipText, done && { textDecorationLine: 'line-through' }]} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </View>
                    )
                  })}
                  {extra > 0 && <Text style={styles.more}>+{extra}</Text>}
                </Pressable>
              )
            })}
          </View>
        ))}
      </View>
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { flex: 1 },
  weekdays: { flexDirection: 'row', paddingBottom: 8 },
  weekday: { flex: 1, textAlign: 'center', color: colors.faint, fontSize: 13, fontWeight: '700' },
  grid: { flex: 1 },
  week: { flex: 1, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cell: { flex: 1, paddingHorizontal: 1, paddingTop: 2, gap: CHIP_GAP, overflow: 'hidden' },
  weekend: { backgroundColor: colors.card },
  number: { height: DAY_NUMBER_HEIGHT - 4, minWidth: DAY_NUMBER_HEIGHT - 4, borderRadius: (DAY_NUMBER_HEIGHT - 4) / 2, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  numberToday: { backgroundColor: colors.primary },
  numberText: { color: colors.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  numberTodayText: { color: colors.onPrimary, fontWeight: '700' },
  chip: { height: CHIP_HEIGHT, borderRadius: 5, paddingHorizontal: 2, justifyContent: 'center' },
  chipText: { color: colors.text, fontSize: 10, fontWeight: '600' },
  holidayText: { color: '#FFFFFF' },
  more: { color: colors.muted, fontSize: 11, fontWeight: '700', textAlign: 'center' },
})
