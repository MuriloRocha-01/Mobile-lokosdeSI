import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AccountFormModal } from '../components/AccountFormModal'
import { EmptyState } from '../components/EmptyState'
import { NetWorthCard } from '../components/NetWorthCard'
import { TransferFormModal } from '../components/TransferFormModal'
import { deleteTransfer, errorMessage, getAccounts, getNetWorth, getTransfers } from '../services/api'
import { readCache, writeCache } from '../services/cache'
import { dateBr } from '../utils/calendarUtils'
import { confirmDestructive } from '../utils/confirm'
import { accountKind } from '../utils/accounts'
import { brl } from '../utils/format'
import { radius, shadow } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { FinanceAccount, FinanceTransfer, NetWorth } from '../@types/api'

/** "Minhas contas": onde está o seu dinheiro (bancos, carteira, dinheiro vivo) e o saldo de cada uma. */
export function AccountsScreen({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  const [accounts, setAccounts] = useState<FinanceAccount[] | null>(null)
  const [error, setError] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<FinanceAccount | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [transfers, setTransfers] = useState<FinanceTransfer[]>([])
  const [worth, setWorth] = useState<NetWorth | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState<FinanceTransfer | null>(null)

  const load = useCallback(async () => {
    setError('')
    let arrived = false
    // Abre com as últimas contas guardadas enquanto as novas vêm do servidor.
    void readCache<{ accounts: FinanceAccount[]; transfers: FinanceTransfer[]; worth: NetWorth | null }>('accounts').then(saved => {
      if (!saved || arrived) return
      setAccounts(current => current ?? saved.accounts); setTransfers(current => (current.length ? current : saved.transfers)); setWorth(current => current ?? saved.worth)
    })
    const worthRequest = getNetWorth().catch(() => null) // extra: se falhar, o resto da tela continua
    void worthRequest.then(setWorth)
    try {
      const [list, recent] = await Promise.all([getAccounts(true), getTransfers(20)])
      arrived = true
      setAccounts(list); setTransfers(recent)
      void worthRequest.then(next => writeCache('accounts', { accounts: list, transfers: recent, worth: next }))
    } catch (err) { setError(errorMessage(err)) }
  }, [])
  useEffect(() => { void load() }, [load])

  const transferred = () => { setTransferOpen(false); setEditingTransfer(null); void load(); onChanged() }
  const undo = (transfer: FinanceTransfer) => confirmDestructive('Desfazer transferência?', `${brl(transfer.amount)} volta para a conta de origem.`, 'Desfazer', () => {
    void deleteTransfer(transfer.id).then(() => { void load(); onChanged() }).catch(err => setError(errorMessage(err)))
  })
  const changed = () => { setFormOpen(false); setEditing(null); void load(); onChanged() }
  const open = (account: FinanceAccount | null) => { setEditing(account); setFormOpen(true) }
  const visible = (accounts ?? []).filter(account => showArchived || !account.archived)
  const total = (accounts ?? []).reduce((sum, account) => sum + account.balance, 0)
  const active = (accounts ?? []).filter(account => !account.archived)
  const nameOf = (id: number) => accounts?.find(account => account.id === id)?.name ?? 'Conta'
  const hasArchived = (accounts ?? []).some(account => account.archived)

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.row}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Voltar" style={styles.iconButton}><MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} /></Pressable>
          <Text style={styles.screenTitle}>Minhas contas</Text>
        </View>

        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Saldo somado das contas</Text>
          <Text style={[styles.totalValue, total < 0 && { color: colors.expense }]} adjustsFontSizeToFit numberOfLines={1}>{accounts ? brl(total) : '—'}</Text>
          <Text style={styles.hint}>Realizado até hoje, com o saldo inicial de cada conta.</Text>
        </View>

        <NetWorthCard worth={worth} />

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {!accounts && !error ? <ActivityIndicator color={colors.muted} style={{ marginTop: 24 }} /> : null}

        {visible.map(account => {
          const kind = accountKind(account.kind)
          return (
            <Pressable key={account.id} onPress={() => open(account)} accessibilityRole="button" accessibilityLabel={`${account.name}, saldo ${brl(account.balance)}. Toque para editar.`} style={({ pressed }) => [styles.account, account.archived && { opacity: 0.6 }, pressed && { opacity: 0.8 }]}>
              <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}><MaterialCommunityIcons name={kind.icon} size={24} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>{account.name}</Text>
                  {account.is_default ? <View style={styles.badge}><Text style={styles.badgeText}>Padrão</Text></View> : null}
                  {account.archived ? <View style={styles.badge}><Text style={styles.badgeText}>Arquivada</Text></View> : null}
                </View>
                <Text style={styles.sub} numberOfLines={1}>{account.institution ? `${kind.label} · ${account.institution}` : kind.label}</Text>
              </View>
              <Text style={[styles.balance, { color: account.balance < 0 ? colors.expense : colors.text }]}>{brl(account.balance)}</Text>
            </Pressable>
          )
        })}

        {accounts && accounts.every(account => account.is_default || account.archived) && visible.length <= 1 ? (
          <EmptyState icon="bank-plus" title="Adicione suas outras contas" description="Cadastre o Nubank, a carteira, o dinheiro vivo... e escolha a conta ao lançar. Os lançamentos que você já tem ficam na Conta principal." />
        ) : null}

        {hasArchived ? (
          <View style={styles.toggleRow}><Text style={styles.sub}>Mostrar contas arquivadas</Text><Switch value={showArchived} onValueChange={setShowArchived} accessibilityLabel="Mostrar contas arquivadas" trackColor={{ true: colors.primary, false: colors.cardHigh }} thumbColor={colors.onPrimary} /></View>
        ) : null}

        <Pressable onPress={() => open(null)} accessibilityRole="button" style={styles.add}>
          <MaterialCommunityIcons name="plus" size={22} color={colors.onPrimary} /><Text style={styles.addText}>Nova conta</Text>
        </Pressable>
        {active.length > 1 ? (
          <Pressable onPress={() => setTransferOpen(true)} accessibilityRole="button" style={styles.transfer}>
            <MaterialCommunityIcons name="swap-horizontal" size={22} color={colors.primary} /><Text style={styles.transferText}>Transferir entre contas</Text>
          </Pressable>
        ) : null}

        {transfers.length > 0 ? (
          <View style={{ gap: 8, marginTop: 8 }}>
            <Text style={styles.section}>Transferências recentes</Text>
            {transfers.map(transfer => (
              <View key={transfer.id} style={styles.transferRow}>
                <Pressable onPress={() => setEditingTransfer(transfer)} accessibilityRole="button" accessibilityLabel={`Editar transferência de ${nameOf(transfer.from_account_id)} para ${nameOf(transfer.to_account_id)}`} style={styles.transferBody}>
                  <MaterialCommunityIcons name="swap-horizontal" size={22} color={colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{nameOf(transfer.from_account_id)} → {nameOf(transfer.to_account_id)}</Text>
                    <Text style={styles.sub} numberOfLines={1}>{dateBr(transfer.date)}{transfer.status === 'pending' ? ' · agendada' : ''}{transfer.description ? ' · ' + transfer.description : ''}</Text>
                  </View>
                  <Text style={styles.balance}>{brl(transfer.amount)}</Text>
                </Pressable>
                <Pressable onPress={() => undo(transfer)} accessibilityRole="button" accessibilityLabel="Desfazer transferência" style={styles.iconButton}><MaterialCommunityIcons name="undo-variant" size={20} color={colors.muted} /></Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {active.length > 1 ? <TransferFormModal visible={transferOpen} accounts={active} onClose={() => setTransferOpen(false)} onSaved={transferred} /> : null}
      {editingTransfer ? <TransferFormModal visible accounts={accounts?.filter(account => !account.archived || account.id === editingTransfer.from_account_id || account.id === editingTransfer.to_account_id) ?? active} transfer={editingTransfer} onClose={() => setEditing(null)} onSaved={transferred} /> : null}
      <AccountFormModal visible={formOpen} account={editing} onClose={() => { setFormOpen(false); setEditing(null) }} onSaved={changed} onDeleted={changed} />
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 44, height: 44, justifyContent: 'center' },
  screenTitle: { color: colors.text, fontSize: 24, fontWeight: '700' },
  totalCard: { backgroundColor: colors.primarySoft, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.primaryBorder, padding: 22, gap: 4 },
  totalLabel: { color: colors.muted, fontSize: 14 },
  totalValue: { color: colors.text, fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.expense, fontSize: 14, lineHeight: 20 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, ...shadow },
  icon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  badge: { borderRadius: 8, backgroundColor: colors.cardHigh, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  balance: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  add: { minHeight: 54, borderRadius: radius.lg, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  section: { color: colors.text, fontSize: 16, fontWeight: '700' },
  transfer: { minHeight: 50, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  transferText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  transferBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  transferRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  addText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
})
