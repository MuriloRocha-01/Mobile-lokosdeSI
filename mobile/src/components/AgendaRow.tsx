import { MaterialCommunityIcons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { describeRepeat } from '../utils/agendaCalendar'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { AgendaItem } from '../@types/api'

interface Props {
  item: AgendaItem
  onToggle: (item: AgendaItem) => void
}

/** Uma linha da agenda: o círculo para marcar como feito, o título e a hora / repetição / lembrete. */
export function AgendaRow({ item, onToggle }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const done = item.status === 'concluido'
  const repeat = describeRepeat(item)
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onToggle(item)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? `Reabrir ${item.title}` : `Concluir ${item.title}`}
        hitSlop={10}
        style={[styles.check, done && styles.checkOn]}
      >
        {done && <MaterialCommunityIcons name="check" size={18} color={colors.onPrimary} />}
      </Pressable>
      <View style={styles.body}>
        <Text style={[styles.title, done && styles.done]} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.meta}>
          <Text style={styles.metaText}>{item.time ?? 'Dia todo'}</Text>
          {repeat ? (
            <View style={styles.badge}>
              <MaterialCommunityIcons name="repeat" size={14} color={colors.faint} />
              <Text style={styles.metaText}>{repeat}</Text>
            </View>
          ) : null}
          {item.reminder_minutes !== null ? <MaterialCommunityIcons name="bell-outline" size={14} color={colors.faint} /> : null}
        </View>
      </View>
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  check: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  body: { flex: 1 },
  title: { color: colors.text, fontSize: 17, fontWeight: '600' },
  done: { color: colors.faint, textDecorationLine: 'line-through' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 5 },
  metaText: { color: colors.faint, fontSize: 13, fontVariant: ['tabular-nums'] },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
})
