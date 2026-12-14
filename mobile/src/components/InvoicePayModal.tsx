import { useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { errorMessage, payInvoice, setCardAccount } from '../services/api'
import { brl, monthTitle } from '../utils/format'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { FinanceAccount } from '../@types/api'
import { Chip } from './Chip'

export interface InvoiceToPay {
  cardId: number
  cardName: string
  /** Conta que já paga este cartão, se houver. */
  cardAccountId: number | null
  /** Mês do vencimento, "2026-12". */
  month: string
  count: number
  total: number
}

interface Props {
  invoice: InvoiceToPay | null
  /** Contas ativas: de onde o dinheiro pode sair. */
  accounts: FinanceAccount[]
  onClose: () => void
  onPaid: () => void
}

/** Pagar a fatura: escolhe a conta, e as compras pendentes daquela fatura viram pagas de uma vez. */
export function InvoicePayModal({ invoice, accounts, onClose, onPaid }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={invoice !== null} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {invoice && accounts.length > 0 ? <PayForm invoice={invoice} accounts={accounts} onClose={onClose} onPaid={onPaid} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function PayForm({ invoice, accounts, onClose, onPaid }: { invoice: InvoiceToPay; accounts: FinanceAccount[]; onClose: () => void; onPaid: () => void }) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const initial = accounts.find(account => account.id === invoice.cardAccountId) ?? accounts.find(account => account.is_default) ?? accounts[0]
  const [accountId, setAccountId] = useState(initial.id)
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const chosen = accounts.find(account => account.id === accountId)
  const changesCardAccount = accountId !== invoice.cardAccountId

  async function pay() {
    if (busy) return
    setBusy(true); setError('')
    try {
      await payInvoice(invoice.cardId, { month: invoice.month, account_id: accountId })
      // O pagamento já foi feito; guardar a conta do cartão é um extra e não deve desfazer o aviso de sucesso.
      if (remember && changesCardAccount) await setCardAccount(invoice.cardId, accountId).catch(() => undefined)
      onPaid()
    } catch (err) { setError(errorMessage(err)); setBusy(false) }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
      <Text style={styles.title}>Pagar fatura</Text>
      <Text style={styles.hint}>{invoice.cardName} · vencimento em {monthTitle(invoice.month)}</Text>
      <Text style={styles.amount}>{brl(invoice.total)}</Text>
      <Text style={styles.hint}>{invoice.count === 1 ? '1 compra pendente vira paga' : `${invoice.count} compras pendentes viram pagas`}, com a data de hoje.</Text>
      <Text style={styles.label}>Pagar com</Text>
      <View style={styles.chips}>{accounts.map(account => <Chip key={account.id} label={account.name} selected={accountId === account.id} onPress={() => setAccountId(account.id)} />)}</View>
      {chosen ? <Text style={styles.hint}>Saldo de {chosen.name}: {brl(chosen.balance)}{chosen.balance < invoice.total ? ' · menor que a fatura' : ''}</Text> : null}
      {changesCardAccount ? (
        <View style={styles.switchRow}>
          <Text style={[styles.hint, { flex: 1 }]}>Usar {chosen?.name} sempre que pagar este cartão</Text>
          <Switch accessibilityLabel="Lembrar a conta deste cartão" value={remember} onValueChange={setRemember} />
        </View>
      ) : null}
      {error ? <Text style={{ color: colors.expense }} accessibilityRole="alert">{error}</Text> : null}
      <Pressable onPress={() => void pay()} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Pagar {brl(invoice.total)}</Text>}
      </Pressable>
      <Pressable onPress={onClose} disabled={busy} style={styles.cancel} accessibilityRole="button"><Text style={styles.hint}>Cancelar</Text></Pressable>
    </ScrollView>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 20, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  amount: { color: colors.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  label: { color: colors.muted, fontSize: 13, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  button: { minHeight: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
})
