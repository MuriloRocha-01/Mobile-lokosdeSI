import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { describeDate, describeRepeatKind, repeatOptions, repeatToApi, splitIso } from '../utils/agendaForm'
import type { RepeatKind } from '../utils/agendaForm'
import { createAgendaItem, errorMessage } from '../services/api'
import { DateWheelDialog, TimeWheelDialog, WeekdaysDialog } from '../components/AgendaPickers'
import { OptionDialog } from '../components/PickerDialog'
import { todayIso } from '../utils/format'
import { success, tap, warning } from '../utils/haptics'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'

type AgendaType = 'tarefa' | 'evento' | 'compromisso'
type Dialog = 'date' | 'time' | 'reminder' | 'repeat' | 'weekdays' | 'type' | null

const TYPES: { id: AgendaType; label: string; icon: 'checkbox-marked-circle-outline' | 'calendar-clock' | 'party-popper' }[] = [
  { id: 'tarefa', label: 'Tarefa', icon: 'checkbox-marked-circle-outline' },
  { id: 'compromisso', label: 'Compromisso', icon: 'calendar-clock' },
  { id: 'evento', label: 'Evento', icon: 'party-popper' },
]

const REMINDERS: { id: number | null; label: string }[] = [
  { id: null, label: 'Nenhum' },
  { id: 0, label: 'Na hora' },
  { id: 10, label: '10 minutos antes' },
  { id: 30, label: '30 minutos antes' },
  { id: 60, label: '1 hora antes' },
  { id: 1440, label: '1 dia antes' },
]

const reminderLabel = (minutes: number | null) => REMINDERS.find((option) => option.id === minutes)?.label ?? 'Nenhum'

interface Props {
  onClose: () => void
  onSaved: (message: string) => void
  /** Dia já escolhido (ao tocar num dia do calendário); sem ele, hoje. */
  initialDate?: string
}

/**
 * "Adicionar" na agenda: nome e uma lista de linhas (Data, Hora, Lembrete, Repetir, Tipo). Tocar numa linha abre uma
 * caixa só para aquela escolha. Uma rotina ("todo dia às 7h: tomar vitamina") é um item com repetição e lembrete.
 */
export function NewAgendaItemScreen({ onClose, onSaved, initialDate }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  const today = todayIso()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(initialDate ?? today)
  const [time, setTime] = useState<string | null>(null) // "07:00"; null = o dia todo
  const [repeat, setRepeat] = useState<RepeatKind>('none')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [reminder, setReminder] = useState<number | null>(0)
  const [pickedType, setPickedType] = useState<AgendaType | null>(null) // null = automático
  const [dialog, setDialog] = useState<Dialog>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Sem escolha do usuário: rotina ou item sem hora é "tarefa"; um dia e hora marcados são "compromisso".
  const type: AgendaType = pickedType ?? (repeat !== 'none' || !time ? 'tarefa' : 'compromisso')
  const typeInfo = TYPES.find((option) => option.id === type) ?? TYPES[0]
  const ready = title.trim().length > 0

  async function save() {
    if (saving) return
    setError('')
    if (!ready) return fail('Dê um nome ao item.')
    setSaving(true)
    const { recurrence, recurrence_days } = repeatToApi(repeat, weekdays, date)
    try {
      await createAgendaItem({ title: title.trim(), type, date, time, recurrence, recurrence_days, reminder_minutes: reminder })
      success()
      onSaved(repeat !== 'none' ? `Rotina “${title.trim()}” criada` : `“${title.trim()}” adicionado à agenda`)
    } catch (err) {
      fail(errorMessage(err))
      setSaving(false)
    }
  }

  function fail(message: string) {
    warning()
    setError(message)
  }

  function chooseRepeat(id: RepeatKind) {
    setRepeat(id)
    setDialog(null)
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.topBar}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12} style={styles.close}>
          <MaterialCommunityIcons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.heading} accessibilityRole="header">Adicionar</Text>
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <MaterialCommunityIcons name={typeInfo.icon} size={46} color={colors.primary} />
        </View>

        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Nome"
          placeholderTextColor={colors.faint}
          maxLength={200}
          autoFocus
          returnKeyType="done"
          accessibilityLabel="Nome"
          style={styles.title}
        />

        <View style={styles.group}>
          <Row label="Data" value={describeDate(date, today)} onPress={() => setDialog('date')} styles={styles} colors={colors} />
          <Row label="Hora" value={time ?? 'Dia todo'} onPress={() => setDialog('time')} styles={styles} colors={colors} />
          <Row label="Lembrete" value={reminderLabel(reminder)} onPress={() => setDialog('reminder')} onClear={reminder === null ? undefined : () => setReminder(null)} clearLabel="Remover lembrete" styles={styles} colors={colors} />
          <Row label="Repetir" value={describeRepeatKind(repeat, weekdays)} onPress={() => setDialog('repeat')} last styles={styles} colors={colors} />
        </View>

        <View style={styles.group}>
          <Row label="Tipo" value={typeInfo.label} onPress={() => setDialog('type')} last styles={styles} colors={colors} />
        </View>

        {reminder !== null && time === null && <Text style={styles.hint}>Sem hora definida, o aviso chega às 8h {reminder >= 1440 ? 'do dia anterior' : 'do dia'}.</Text>}
      </ScrollView>

      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void save()}
        disabled={saving}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
        style={({ pressed }) => [styles.save, (!ready || saving || pressed) && { opacity: ready ? 0.8 : 0.45 }]}
      >
        {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.saveText}>{repeat !== 'none' ? 'Criar rotina' : 'Salvar'}</Text>}
      </Pressable>

      <DateWheelDialog visible={dialog === 'date'} value={date} todayYear={splitIso(today).year} onClose={() => setDialog(null)} onPick={setDate} />
      <TimeWheelDialog visible={dialog === 'time'} value={time} onClose={() => setDialog(null)} onPick={setTime} onClear={() => setTime(null)} />
      <OptionDialog<number | null> visible={dialog === 'reminder'} title="Lembrete" options={REMINDERS} value={reminder} onClose={() => setDialog(null)} onSelect={(id) => { setReminder(id); setDialog(null) }} />
      <OptionDialog<RepeatKind>
        visible={dialog === 'repeat'}
        title="Repetir"
        options={[...repeatOptions(date), { id: 'custom', label: 'Personalizado', separated: true, opens: true }]}
        value={repeat}
        onClose={() => setDialog(null)}
        onSelect={(id) => (id === 'custom' ? setDialog('weekdays') : chooseRepeat(id))}
      />
      <WeekdaysDialog visible={dialog === 'weekdays'} value={weekdays} onClose={() => setDialog(null)} onPick={(days) => { setWeekdays(days); setRepeat('custom') }} />
      <OptionDialog<AgendaType> visible={dialog === 'type'} title="Tipo" options={TYPES} value={type} onClose={() => setDialog(null)} onSelect={(id) => { setPickedType(id); setDialog(null) }} />
    </View>
  )
}

interface RowProps {
  label: string
  value: string
  onPress: () => void
  last?: boolean
  onClear?: () => void
  clearLabel?: string
  styles: ReturnType<typeof createStyles>
  colors: ThemeColors
}

/** Uma linha da lista: nome à esquerda, valor e seta (ou "x" para limpar) à direita. */
function Row({ label, value, onPress, last, onClear, clearLabel, styles, colors }: RowProps) {
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <Pressable
        onPress={() => {
          tap()
          onPress()
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
        {!onClear && <MaterialCommunityIcons name="chevron-right" size={24} color={colors.faint} />}
      </Pressable>
      {onClear && (
        <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={clearLabel} hitSlop={8} style={styles.rowClear}>
          <MaterialCommunityIcons name="close" size={22} color={colors.muted} />
        </Pressable>
      )}
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, gap: 12 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heading: { color: colors.text, fontSize: 20, fontWeight: '700' },
  form: { gap: 14, paddingBottom: 16 },
  avatar: { alignSelf: 'center', width: 120, height: 120, borderRadius: 60, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  title: { height: 64, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 22, fontWeight: '600', paddingHorizontal: 20 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center' },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowMain: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { color: colors.text, fontSize: 17, fontWeight: '600' },
  rowValue: { flex: 1, color: colors.muted, fontSize: 16, textAlign: 'right' },
  rowClear: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { color: colors.faint, fontSize: 13, lineHeight: 19, paddingHorizontal: 4 },
  error: { color: colors.expense, fontSize: 14, textAlign: 'center' },
  save: { height: 60, borderRadius: 30, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: colors.onPrimary, fontSize: 18, fontWeight: '700' },
})
