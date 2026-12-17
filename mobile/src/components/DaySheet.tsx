import { MaterialCommunityIcons } from '@expo/vector-icons'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HOLIDAY_COLOR, dayTitle } from '../utils/agendaCalendar'
import { HOLIDAY_KIND_LABEL } from '../utils/holidays'
import type { Holiday } from '../utils/holidays'
import { tap } from '../utils/haptics'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { AgendaItem } from '../@types/api'
import { AgendaRow } from './AgendaRow'

interface Props {
  /** O dia aberto ("AAAA-MM-DD"); null = fechada. */
  day: string | null
  today: string
  items: AgendaItem[]
  holidays: Holiday[]
  onClose: () => void
  onToggle: (item: AgendaItem) => void
  /** "Adicionar neste dia". */
  onAdd: (day: string) => void
}

/** O que há num dia do calendário, numa folha que sobe de baixo: dá para marcar como feito e adicionar algo novo naquele dia. */
export function DaySheet({ day, today, items, holidays, onClose, onToggle, onAdd }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  return (
    // `onRequestClose` (botão voltar do Android) fecha só a folha, sem passar pelo "voltar" do app.
    <Modal visible={day !== null} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">{day ? dayTitle(day, today) : ''}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={10} style={styles.close}>
              <MaterialCommunityIcons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {holidays.map((holiday) => (
              <View key={holiday.name} style={styles.holiday} accessible accessibilityLabel={`${holiday.name}, ${HOLIDAY_KIND_LABEL[holiday.kind]}`}>
                <MaterialCommunityIcons name="flag" size={22} color={HOLIDAY_COLOR} />
                <View style={styles.holidayBody}>
                  <Text style={styles.holidayName}>{holiday.name}</Text>
                  <Text style={styles.holidayKind}>{HOLIDAY_KIND_LABEL[holiday.kind]}</Text>
                </View>
              </View>
            ))}
            {items.length === 0 && holidays.length === 0 ? <Text style={styles.empty}>Nada marcado para este dia.</Text> : items.map((item) => <AgendaRow key={`${item.id}-${item.date}`} item={item} onToggle={onToggle} />)}
          </ScrollView>
          <Pressable
            onPress={() => {
              tap()
              if (day) onAdd(day)
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.add, pressed && { opacity: 0.8 }]}
          >
            <MaterialCommunityIcons name="plus" size={22} color={colors.onPrimary} />
            <Text style={styles.addText}>Adicionar neste dia</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 20, paddingHorizontal: 20, maxHeight: '75%', gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  list: { flexGrow: 0 },
  holiday: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: HOLIDAY_COLOR, backgroundColor: `${HOLIDAY_COLOR}22` },
  holidayBody: { flex: 1 },
  holidayName: { color: colors.text, fontSize: 17, fontWeight: '600' },
  holidayKind: { color: colors.muted, fontSize: 13, marginTop: 2 },
  empty: { color: colors.faint, fontSize: 15, paddingVertical: 20, textAlign: 'center' },
  add: { height: 54, borderRadius: 27, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
})
