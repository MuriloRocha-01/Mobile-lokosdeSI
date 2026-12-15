import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { daysInMonth, joinIso, monthShort, splitIso } from '../utils/agendaForm'
import { tap } from '../utils/haptics'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { DialogShell } from './PickerDialog'
import { Wheel } from './Wheel'

const pad2 = (n: number) => String(n).padStart(2, '0')

interface DateProps {
  visible: boolean
  /** "AAAA-MM-DD" */
  value: string
  /** A roleta de ano vai de (ano de hoje - 1) a (ano de hoje + 10). */
  todayYear: number
  onClose: () => void
  onPick: (iso: string) => void
}

/** "Data": três roletas (dia, mês, ano). A cada abertura recomeça do valor atual. */
export function DateWheelDialog({ visible, value, todayYear, onClose, onPick }: DateProps) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const start = splitIso(value)
  const [year, setYear] = useState(start.year)
  const [month, setMonth] = useState(start.month)
  const [day, setDay] = useState(start.day)
  useEffect(() => {
    if (!visible) return
    const again = splitIso(value)
    setYear(again.year)
    setMonth(again.month)
    setDay(again.day)
  }, [visible, value])

  const first = Math.min(todayYear - 1, start.year)
  const last = Math.max(todayYear + 10, start.year)
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const total = daysInMonth(year, month)
  const shownDay = Math.min(day, total)

  return (
    <DialogShell visible={visible} title="Data" onClose={onClose} onConfirm={() => { onPick(joinIso(year, month, shownDay)); onClose() }}>
      <View style={styles.wheels}>
        <Wheel accessibilityLabel="Dia" width={72} items={Array.from({ length: total }, (_, i) => pad2(i + 1))} index={shownDay - 1} onChange={(i) => setDay(i + 1)} />
        <Wheel accessibilityLabel="Mês" width={96} items={Array.from({ length: 12 }, (_, i) => monthShort(i + 1).replace('.', ''))} index={month - 1} onChange={(i) => setMonth(i + 1)} />
        <Wheel accessibilityLabel="Ano" width={96} items={years.map(String)} index={Math.max(0, years.indexOf(year))} onChange={(i) => setYear(years[i])} />
      </View>
    </DialogShell>
  )
}

interface TimeProps {
  visible: boolean
  /** "07:30"; null = dia todo (a roleta abre em 09:00). */
  value: string | null
  onClose: () => void
  onPick: (time: string) => void
  /** "Dia todo": limpa a hora. */
  onClear: () => void
}

/** "Hora": roletas de hora e minuto (de 5 em 5), com atalho "Dia todo". */
export function TimeWheelDialog({ visible, value, onClose, onPick, onClear }: TimeProps) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const [hour, setHour] = useState(9)
  const [minute, setMinute] = useState(0)
  useEffect(() => {
    if (!visible) return
    setHour(value ? Number(value.slice(0, 2)) : 9)
    // Minutos de 5 em 5; um horário fora dessa grade abre no múltiplo de 5 mais próximo.
    setMinute(value ? (Math.round(Number(value.slice(3)) / 5) * 5) % 60 : 0)
  }, [visible, value])

  return (
    <DialogShell visible={visible} title="Hora" onClose={onClose} onConfirm={() => { onPick(`${pad2(hour)}:${pad2(minute)}`); onClose() }}>
      <View style={styles.wheels}>
        <Wheel accessibilityLabel="Hora" width={84} items={Array.from({ length: 24 }, (_, i) => pad2(i))} index={hour} onChange={setHour} />
        <Text style={styles.colon}>:</Text>
        <Wheel accessibilityLabel="Minuto" width={84} items={Array.from({ length: 12 }, (_, i) => pad2(i * 5))} index={minute / 5} onChange={(i) => setMinute(i * 5)} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => { tap(); onClear(); onClose() }} style={styles.secondary}>
        <Text style={styles.secondaryText}>Dia todo (sem hora)</Text>
      </Pressable>
    </DialogShell>
  )
}

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

interface WeekdaysProps {
  visible: boolean
  /** 0 = segunda ... 6 = domingo */
  value: number[]
  onClose: () => void
  onPick: (days: number[]) => void
}

/** "Personalizado": quais dias da semana repetem. */
export function WeekdaysDialog({ visible, value, onClose, onPick }: WeekdaysProps) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const [days, setDays] = useState<number[]>(value)
  useEffect(() => {
    if (visible) setDays(value)
  }, [visible, value])
  const toggle = (index: number) => setDays((current) => (current.includes(index) ? current.filter((d) => d !== index) : [...current, index]))

  return (
    <DialogShell visible={visible} title="Repetir nos dias" onClose={onClose} confirmDisabled={days.length === 0} onConfirm={() => { onPick(days); onClose() }}>
      <View style={styles.weekdays}>
        {WEEKDAYS.map((label, index) => {
          const on = days.includes(index)
          return (
            <Pressable key={label} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => { tap(); toggle(index) }} style={[styles.weekday, on && styles.weekdayOn]}>
              <Text style={[styles.weekdayText, on && styles.weekdayTextOn]}>{label.slice(0, 1)}</Text>
            </Pressable>
          )
        })}
      </View>
      <Pressable accessibilityRole="button" onPress={() => { tap(); setDays([0, 1, 2, 3, 4]) }} style={styles.secondary}>
        <Text style={styles.secondaryText}>Dias úteis</Text>
      </Pressable>
    </DialogShell>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wheels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginVertical: 6 },
  colon: { color: colors.text, fontSize: 22, fontWeight: '700' },
  secondary: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 8 },
  secondaryText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  weekdays: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginVertical: 14 },
  weekday: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  weekdayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  weekdayText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  weekdayTextOn: { color: colors.onPrimary },
})
