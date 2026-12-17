import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { errorMessage, listAgenda, setAgendaStatus, setOccurrenceDone } from '../services/api'
import { readCache, writeCache } from '../services/cache'
import * as storage from '../services/storage'
import { HOLIDAY_COLOR, groupByDay, monthRange } from '../utils/agendaCalendar'
import { MONTH_NAMES_PT, shiftMonth } from '../utils/calendarUtils'
import { addDays, dayHeading, todayIso } from '../utils/format'
import { HOLIDAY_KIND_LABEL, holidaysByDay } from '../utils/holidays'
import { success, tap } from '../utils/haptics'
import { AgendaRow } from '../components/AgendaRow'
import { DaySheet } from '../components/DaySheet'
import { EmptyState } from '../components/EmptyState'
import { MonthCalendar } from '../components/MonthCalendar'
import { NoticeBanner } from '../components/NoticeBanner'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { AgendaItem } from '../@types/api'
import { FAB_SIZE } from './FinanceScreen'

const DAYS_SHOWN = 14
const HOLIDAYS_KEY = 'ecossistema.agenda.holidays'

interface Props {
  /** Muda depois de criar um item: a agenda busca de novo. */
  refreshKey: number
  notice: string
  /** Abre o "Adicionar"; com `day`, já com aquele dia escolhido. */
  onNew: (day?: string) => void
  /** Chamado depois de marcar/desmarcar algo (o app reagenda os lembretes). */
  onChanged: () => void
}

/**
 * Aba "Agenda": abre no calendário do mês, com cada compromisso (e os feriados) marcado no seu dia; tocar num dia
 * mostra o que há nele e deixa adicionar algo naquele dia. O botão do canto troca para a lista dos próximos dias.
 */
export function AgendaScreen({ refreshKey, notice, onNew, onChanged }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  const today = todayIso()
  const [view, setView] = useState<'month' | 'list'>('month')
  const [cursor, setCursor] = useState(() => ({ year: Number(today.slice(0, 4)), month0: Number(today.slice(5, 7)) - 1 }))
  const [showHolidays, setShowHolidays] = useState(true)
  const [monthItems, setMonthItems] = useState<AgendaItem[] | null>(null)
  const [listItems, setListItems] = useState<AgendaItem[] | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  // Os feriados vêm pré-ligados; quem desligar, continua desligado na próxima vez.
  useEffect(() => {
    let alive = true
    void storage.getItem(HOLIDAYS_KEY).then((saved) => {
      if (alive && saved === '0') setShowHolidays(false)
    })
    return () => {
      alive = false
    }
  }, [])

  const toggleHolidays = () => {
    tap()
    const next = !showHolidays
    setShowHolidays(next)
    void storage.setItem(HOLIDAYS_KEY, next ? '1' : '0')
  }

  // ---- mês
  const monthRequest = useRef(0)
  const shownMonth = useRef<string | null>(null)
  const loadMonth = useCallback(async () => {
    const current = ++monthRequest.current
    const { from, to } = monthRange(cursor.year, cursor.month0)
    const key = `agenda:${from.slice(0, 7)}`
    if (shownMonth.current !== key) setMonthItems(null) // outro mês: não mostra os compromissos do anterior
    setError('')
    let arrived = false
    void readCache<AgendaItem[]>(key).then((saved) => {
      if (!saved || arrived || current !== monthRequest.current) return
      shownMonth.current = key
      setMonthItems(saved)
    })
    try {
      const next = await listAgenda(from, to)
      arrived = true
      if (current !== monthRequest.current) return
      shownMonth.current = key
      setMonthItems(next)
      writeCache(key, next)
    } catch (err) {
      if (current === monthRequest.current) setError(errorMessage(err))
    }
  }, [cursor])

  // ---- lista dos próximos dias
  const loadList = useCallback(async () => {
    setError('')
    try {
      const start = todayIso()
      const next = await listAgenda(start, addDays(start, DAYS_SHOWN - 1))
      setListItems(next)
      writeCache('agenda', next)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  // Abre com a última lista guardada (dias que já passaram saem) enquanto a nova chega do servidor.
  useEffect(() => {
    let alive = true
    void readCache<AgendaItem[]>('agenda').then((saved) => {
      if (alive && saved) setListItems((current) => current ?? saved.filter((item) => item.date >= todayIso()))
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (view === 'month') void loadMonth()
    else void loadList()
  }, [view, loadMonth, loadList, refreshKey])

  async function toggle(item: AgendaItem) {
    const done = item.status !== 'concluido'
    tap()
    try {
      const updated = item.recurrence !== 'none' ? await setOccurrenceDone(item.id, item.date, done) : await setAgendaStatus(item.id, done ? 'concluido' : 'pendente')
      const apply = (current: AgendaItem[] | null) => (current ?? []).map((row) => (row.id === item.id && row.date === item.date ? { ...row, status: updated.status } : row))
      setMonthItems(apply)
      setListItems(apply)
      if (done) success()
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const range = useMemo(() => monthRange(cursor.year, cursor.month0), [cursor])
  const byDay = useMemo(() => groupByDay(monthItems ?? []), [monthItems])
  const monthHolidays = useMemo(() => (showHolidays ? holidaysByDay(range.from, range.to) : {}), [showHolidays, range])

  const listGroups = useMemo(() => {
    const start = todayIso()
    const holidays = showHolidays ? holidaysByDay(start, addDays(start, DAYS_SHOWN - 1)) : {}
    const days = new Set<string>([...Object.keys(holidays), ...(listItems ?? []).map((item) => item.date)])
    const grouped = groupByDay(listItems ?? [])
    return [...days].sort().map((day) => ({ day, items: grouped[day] ?? [], holidays: holidays[day] ?? [] }))
  }, [listItems, showHolidays])

  const goToMonth = (delta: number) => {
    tap()
    setCursor((current) => shiftMonth(current.year, current.month0, delta))
  }
  const goToToday = () => setCursor({ year: Number(today.slice(0, 4)), month0: Number(today.slice(5, 7)) - 1 })
  const viewingToday = cursor.year === Number(today.slice(0, 4)) && cursor.month0 === Number(today.slice(5, 7)) - 1

  const headerButtons = (
    <View style={styles.buttons}>
      <Pressable onPress={toggleHolidays} accessibilityRole="switch" accessibilityState={{ checked: showHolidays }} accessibilityLabel="Mostrar feriados" hitSlop={6} style={[styles.roundButton, showHolidays && styles.roundButtonOn]}>
        <MaterialCommunityIcons name={showHolidays ? 'flag' : 'flag-outline'} size={22} color={showHolidays ? HOLIDAY_COLOR : colors.muted} />
      </Pressable>
      <Pressable
        onPress={() => {
          tap()
          setView(view === 'month' ? 'list' : 'month')
        }}
        accessibilityRole="button"
        accessibilityLabel={view === 'month' ? 'Ver como lista' : 'Ver o calendário do mês'}
        hitSlop={6}
        style={styles.roundButton}
      >
        <MaterialCommunityIcons name={view === 'month' ? 'format-list-bulleted' : 'calendar-month-outline'} size={22} color={colors.text} />
      </Pressable>
    </View>
  )

  const errorBox = error ? (
    <Pressable onPress={() => void (view === 'month' ? loadMonth() : loadList())} style={styles.errorBox}>
      <Text style={styles.errorText}>{error}</Text>
      <Text style={styles.errorAction}>Tocar para tentar de novo</Text>
    </Pressable>
  ) : null

  return (
    <View style={styles.screen}>
      {view === 'month' ? (
        <View style={[styles.month, { paddingTop: insets.top + 12 }]}>
          <View style={styles.header}>
            <Pressable onPress={() => goToMonth(-1)} accessibilityRole="button" accessibilityLabel="Mês anterior" hitSlop={8} style={styles.arrow}>
              <MaterialCommunityIcons name="chevron-left" size={28} color={colors.text} />
            </Pressable>
            <Pressable onPress={goToToday} accessibilityRole="button" accessibilityLabel={`${MONTH_NAMES_PT[cursor.month0]} de ${cursor.year}${viewingToday ? '' : ', voltar para hoje'}`} style={styles.titleButton}>
              <Text style={styles.monthTitle} numberOfLines={1}>
                {MONTH_NAMES_PT[cursor.month0]} de {cursor.year}
              </Text>
            </Pressable>
            <Pressable onPress={() => goToMonth(1)} accessibilityRole="button" accessibilityLabel="Próximo mês" hitSlop={8} style={styles.arrow}>
              <MaterialCommunityIcons name="chevron-right" size={28} color={colors.text} />
            </Pressable>
            {headerButtons}
          </View>
          {errorBox}
          <View style={styles.calendar}>
            <MonthCalendar year={cursor.year} month0={cursor.month0} byDay={byDay} holidays={monthHolidays} today={today} onSelectDay={setSelectedDay} />
            {monthItems === null && !error && <ActivityIndicator color={colors.muted} style={styles.loading} />}
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: FAB_SIZE + 48 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                void loadList().finally(() => setRefreshing(false))
              }}
              tintColor={colors.muted}
              colors={[colors.muted]}
              progressBackgroundColor={colors.card}
            />
          }
        >
          <View style={styles.listHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Agenda</Text>
              <Text style={styles.subtitle}>Próximos {DAYS_SHOWN} dias</Text>
            </View>
            {headerButtons}
          </View>

          {errorBox}
          {listItems === null ? (
            error ? null : <ActivityIndicator color={colors.muted} style={styles.center} />
          ) : listGroups.length === 0 ? (
            <EmptyState icon="calendar-heart" title="Espaço para os seus planos" description="Adicione um compromisso ou uma rotina. Os próximos dias aparecem aqui." action="Adicionar à agenda" onAction={() => onNew()} />
          ) : (
            listGroups.map(({ day, items, holidays }) => (
              <View key={day} style={styles.group}>
                <Text style={styles.dayTitle}>{dayHeading(day)}</Text>
                {holidays.map((holiday) => (
                  <View key={holiday.name} style={styles.holiday} accessible accessibilityLabel={`${holiday.name}, ${HOLIDAY_KIND_LABEL[holiday.kind]}`}>
                    <MaterialCommunityIcons name="flag" size={22} color={HOLIDAY_COLOR} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.holidayName}>{holiday.name}</Text>
                      <Text style={styles.holidayKind}>{HOLIDAY_KIND_LABEL[holiday.kind]}</Text>
                    </View>
                  </View>
                ))}
                {items.map((item) => (
                  <AgendaRow key={`${item.id}-${item.date}`} item={item} onToggle={(row) => void toggle(row)} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
      )}

      <NoticeBanner notice={notice} />

      <Pressable
        onPress={() => {
          tap()
          onNew()
        }}
        accessibilityRole="button"
        accessibilityLabel="Novo item na agenda"
        style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.94 }] }]}
      >
        <MaterialCommunityIcons name="plus" size={30} color={colors.onPrimary} />
      </Pressable>

      <DaySheet
        day={selectedDay}
        today={today}
        items={selectedDay ? (byDay[selectedDay] ?? []) : []}
        holidays={selectedDay ? (monthHolidays[selectedDay] ?? []) : []}
        onClose={() => setSelectedDay(null)}
        onToggle={(item) => void toggle(item)}
        onAdd={(day) => {
          setSelectedDay(null)
          onNew(day)
        }}
      />
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  month: { flex: 1, paddingHorizontal: 8 },
  header: { flexDirection: 'row', alignItems: 'center', paddingBottom: 12, paddingRight: 4 },
  arrow: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleButton: { flex: 1, minHeight: 44, justifyContent: 'center' },
  monthTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: 8 },
  roundButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  roundButtonOn: { borderColor: HOLIDAY_COLOR },
  calendar: { flex: 1 },
  loading: { position: 'absolute', top: 60, alignSelf: 'center' },
  content: { paddingHorizontal: 20, gap: 12 },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: colors.text, fontSize: 30, fontWeight: '700' },
  subtitle: { color: colors.faint, fontSize: 14, marginTop: -2, marginBottom: 8 },
  center: { marginTop: 32 },
  errorBox: { marginHorizontal: 12, marginBottom: 8, padding: 14, borderRadius: radius.md, backgroundColor: colors.card },
  errorText: { color: colors.expense, fontSize: 14, lineHeight: 20 },
  errorAction: { color: colors.muted, fontSize: 13, marginTop: 6 },
  group: { marginTop: 12 },
  dayTitle: { color: colors.muted, fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  holiday: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: HOLIDAY_COLOR, backgroundColor: `${HOLIDAY_COLOR}22` },
  holidayName: { color: colors.text, fontSize: 17, fontWeight: '600' },
  holidayKind: { color: colors.muted, fontSize: 13, marginTop: 2 },
  fab: { position: 'absolute', right: 20, bottom: 20, width: FAB_SIZE, height: FAB_SIZE, borderRadius: FAB_SIZE / 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: colors.primary, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
})
