import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { createTransfer, errorMessage, updateTransfer } from '../services/api'
import { dateBr, parseAmountText } from '../utils/calendarUtils'
import { brl, todayIso } from '../utils/format'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { FinanceAccount, FinanceTransfer } from '../@types/api'
import { Chip } from './Chip'
import { DateSheet } from './DateSheet'

interface Props {
  visible: boolean
  /** Contas ativas (a transferência só aceita contas não arquivadas). */
  accounts: FinanceAccount[]
  /** Se vier, o formulário edita esta transferência em vez de criar uma nova. */
  transfer?: FinanceTransfer | null
  onClose: () => void
  onSaved: () => void
}

export function TransferFormModal({ visible, accounts, transfer, onClose, onSaved }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {visible && <TransferForm accounts={accounts} transfer={transfer} onClose={onClose} onSaved={onSaved} />}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function TransferForm({ accounts, transfer, onClose, onSaved }: Omit<Props, 'visible'>) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const initialFrom = accounts.find(account => account.id === transfer?.from_account_id) ?? accounts.find(account => account.is_default) ?? accounts[0]
  const [from, setFrom] = useState<number>(initialFrom.id)
  const [to, setTo] = useState<number>((accounts.find(account => account.id === transfer?.to_account_id) ?? accounts.find(account => account.id !== initialFrom.id) ?? initialFrom).id)
  const [amountText, setAmountText] = useState(transfer ? String(transfer.amount).replace('.', ',') : '')
  const [description, setDescription] = useState(transfer?.description ?? '')
  const [date, setDate] = useState(transfer?.date ?? todayIso())
  const [dateOpen, setDateOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const amount = parseAmountText(amountText)
  const source = accounts.find(account => account.id === from)

  // Escolher no "Para" a conta que já é a de origem (ou o contrário) troca as duas, em vez de recusar.
  const pickFrom = (id: number) => { if (id === to) setTo(from); setFrom(id) }
  const pickTo = (id: number) => { if (id === from) setFrom(to); setTo(id) }

  async function save() {
    if (busy) return
    if (amount === null || amount <= 0) { setError('Informe o valor da transferência.'); return }
    setBusy(true); setError('')
    try {
      // Data futura = agendada (não mexe nos saldos até vencer); hoje ou antes = já realizada.
      const input = { from_account_id: from, to_account_id: to, amount, description: description.trim(), date, status: date > todayIso() ? 'pending' as const : 'settled' as const }
      if (transfer) await updateTransfer(transfer.id, input)
      else await createTransfer(input)
      onSaved()
    } catch (err) { setError(errorMessage(err)); setBusy(false) }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
      <Text style={styles.title}>{transfer ? 'Editar transferência' : 'Transferir entre contas'}</Text>
      <Text style={styles.hint}>O dinheiro muda de conta. Não conta como receita nem como despesa.</Text>
      <Text style={styles.label}>De</Text>
      <View style={styles.chips}>{accounts.map(account => <Chip key={account.id} label={account.name} selected={from === account.id} onPress={() => pickFrom(account.id)} />)}</View>
      {source ? <Text style={styles.hint}>Saldo de {source.name}: {brl(source.balance)}</Text> : null}
      <View style={styles.arrow}><MaterialCommunityIcons name="arrow-down" size={20} color={colors.muted} /></View>
      <Text style={styles.label}>Para</Text>
      <View style={styles.chips}>{accounts.map(account => <Chip key={account.id} label={account.name} selected={to === account.id} onPress={() => pickTo(account.id)} />)}</View>
      <Text style={styles.label}>Valor (R$)</Text>
      <TextInput accessibilityLabel="Valor da transferência" value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" placeholder="0,00" placeholderTextColor={colors.faint} style={styles.input} />
      <Text style={styles.label}>Data</Text>
      <Pressable onPress={() => setDateOpen(true)} accessibilityRole="button" accessibilityLabel={`Data da transferência: ${dateBr(date)}`} style={[styles.input, styles.dateButton]}>
        <MaterialCommunityIcons name="calendar-month-outline" size={20} color={colors.muted} />
        <Text style={{ color: colors.text, fontSize: 16 }}>{dateBr(date)}{date === todayIso() ? ' (hoje)' : ''}</Text>
      </Pressable>
      {date > todayIso() ? <Text style={styles.hint}>Data futura: a transferência fica agendada e só muda os saldos nesse dia.</Text> : null}
      <Text style={styles.label}>Descrição (opcional)</Text>
      <TextInput accessibilityLabel="Descrição da transferência" value={description} onChangeText={setDescription} maxLength={200} placeholder="Ex.: Pix para pagar o aluguel" placeholderTextColor={colors.faint} style={styles.input} />
      {error ? <Text style={{ color: colors.expense }} accessibilityRole="alert">{error}</Text> : null}
      <Pressable onPress={() => void save()} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{amount && amount > 0 ? `${transfer ? 'Salvar' : 'Transferir'} ${brl(amount)}` : transfer ? 'Salvar' : 'Transferir'}</Text>}
      </Pressable>
      <Pressable onPress={onClose} disabled={busy} style={styles.cancel} accessibilityRole="button"><Text style={styles.hint}>Cancelar</Text></Pressable>
      <DateSheet mode="single" visible={dateOpen} title="Data da transferência" value={date} onPick={setDate} onClose={() => setDateOpen(false)} />
    </ScrollView>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 20, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  label: { color: colors.muted, fontSize: 13, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dateButton: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  arrow: { alignItems: 'center' },
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontSize: 16 },
  button: { minHeight: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
})
