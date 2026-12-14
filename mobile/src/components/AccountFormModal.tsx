import { useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { createAccount, deleteAccount, errorMessage, updateAccount } from '../services/api'
import { ACCOUNT_KINDS, parseOpeningBalance } from '../utils/accounts'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { FinanceAccount } from '../@types/api'
import { Chip } from './Chip'

interface Props {
  visible: boolean
  /** Conta em edição; vazio = nova conta. */
  account: FinanceAccount | null
  onClose: () => void
  onSaved: (account: FinanceAccount) => void
  onDeleted: () => void
}

export function AccountFormModal({ visible, account, onClose, onSaved, onDeleted }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {visible && <AccountForm key={account?.id ?? 'new'} account={account} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function AccountForm({ account, onClose, onSaved, onDeleted }: Omit<Props, 'visible'>) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const [name, setName] = useState(account?.name ?? '')
  const [kind, setKind] = useState(account?.kind ?? 'checking')
  const [institution, setInstitution] = useState(account?.institution ?? '')
  const [opening, setOpening] = useState(account && account.opening_balance !== 0 ? String(account.opening_balance).replace('.', ',') : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await work() } catch (err) { setError(errorMessage(err)); setBusy(false) }
  }
  const save = () => run(async () => {
    if (!name.trim()) throw new Error('Informe o nome da conta.')
    const openingBalance = parseOpeningBalance(opening)
    if (openingBalance === null) throw new Error('Saldo inicial inválido. Use números, por exemplo 1.250,00 (até R$ 20 milhões).')
    const input = { name: name.trim(), kind, institution: institution.trim(), opening_balance: openingBalance }
    onSaved(account ? await updateAccount(account.id, input) : await createAccount(input))
  })
  const setDefault = () => run(async () => { if (account) onSaved(await updateAccount(account.id, { is_default: true })) })
  const toggleArchive = () => run(async () => { if (account) onSaved(await updateAccount(account.id, { archived: !account.archived })) })
  const remove = () => run(async () => { if (account) { await deleteAccount(account.id); onDeleted() } })

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
      <Text style={styles.title}>{account ? 'Editar conta' : 'Nova conta'}</Text>
      <Text style={styles.hint}>Um nome para organizar onde está o seu dinheiro. Não é uma conexão com o banco.</Text>
      <Text style={styles.label}>Nome</Text>
      <TextInput accessibilityLabel="Nome da conta" value={name} onChangeText={setName} maxLength={60} placeholder="Ex.: Nubank, Itaú, Carteira" placeholderTextColor={colors.faint} style={styles.input} />
      <Text style={styles.label}>Tipo</Text>
      <View style={styles.chips}>{ACCOUNT_KINDS.map(item => <Chip key={item.id} label={item.label} selected={kind === item.id} onPress={() => setKind(item.id)} />)}</View>
      <Text style={styles.label}>Banco ou instituição (opcional)</Text>
      <TextInput accessibilityLabel="Banco ou instituição" value={institution} onChangeText={setInstitution} maxLength={60} placeholder="Ex.: Nu Pagamentos" placeholderTextColor={colors.faint} style={styles.input} />
      <Text style={styles.label}>Saldo inicial (R$)</Text>
      <TextInput accessibilityLabel="Saldo inicial" value={opening} onChangeText={setOpening} keyboardType="numbers-and-punctuation" placeholder="0,00" placeholderTextColor={colors.faint} style={styles.input} />
      <Text style={styles.hint}>Quanto já havia na conta antes dos lançamentos que você registra aqui. Pode ser negativo.</Text>
      {error ? <Text style={{ color: colors.expense }} accessibilityRole="alert">{error}</Text> : null}
      <Pressable onPress={() => void save()} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{account ? 'Salvar alterações' : 'Criar conta'}</Text>}
      </Pressable>
      {account && !account.is_default && !account.archived && <Pressable onPress={() => void setDefault()} disabled={busy} style={styles.secondary} accessibilityRole="button"><Text style={styles.secondaryText}>Usar como conta padrão</Text></Pressable>}
      {account && !account.is_default && <Pressable onPress={() => void toggleArchive()} disabled={busy} style={styles.secondary} accessibilityRole="button"><Text style={styles.secondaryText}>{account.archived ? 'Desarquivar conta' : 'Arquivar conta'}</Text></Pressable>}
      {account && !account.is_default && <Pressable onPress={() => void remove()} disabled={busy} style={styles.secondary} accessibilityRole="button"><Text style={[styles.secondaryText, { color: colors.expense }]}>Apagar conta (só sem lançamentos)</Text></Pressable>}
      {account?.is_default && <Text style={styles.hint}>Esta é a conta padrão: recebe os lançamentos em que você não escolhe uma conta. Para arquivá-la, escolha outra como padrão antes.</Text>}
      <Pressable onPress={onClose} disabled={busy} style={styles.cancel} accessibilityRole="button"><Text style={styles.hint}>Cancelar</Text></Pressable>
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
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontSize: 16 },
  button: { minHeight: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 46, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
})
