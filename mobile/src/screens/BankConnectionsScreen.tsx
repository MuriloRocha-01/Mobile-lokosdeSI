import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EmptyState } from '../components/EmptyState'
import { PluggyConnectModal } from '../components/PluggyConnectModal'
import { radius, shadow } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { createPluggyConnectToken, deleteBankConnection, errorMessage, getBankConnections, registerBankConnection } from '../services/api'
import { connectionStatus, connectionTotals } from '../utils/bankConnections'
import type { ConnectionTone } from '../utils/bankConnections'
import { confirmDestructive } from '../utils/confirm'
import { brl } from '../utils/format'
import type { BankAccount, BankConnection } from '../@types/api'

const AMBER = '#D99A00'
const REFRESH_MS = 6000
const REFRESH_TRIES = 10

const TRUST = [
  { icon: 'eye-outline', text: 'Somente leitura: não conseguimos movimentar seu dinheiro.' },
  { icon: 'key-remove', text: 'Nunca pedimos nem guardamos a senha do banco. Você entra no ambiente do seu banco.' },
  { icon: 'hand-back-right-outline', text: 'Você desconecta quando quiser, aqui ou no app do banco.' },
] as const

const accountLabel = (account: BankAccount) => account.name || (account.type === 'CREDIT' ? 'Cartão de crédito' : 'Conta')

/** "Bancos conectados": todos os seus bancos (Open Finance) num lugar só, com o estado de cada conexão. */
export function BankConnectionsScreen({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const insets = useSafeAreaInsets()
  const [connections, setConnections] = useState<BankConnection[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [session, setSession] = useState<{ token: string; updateItem?: string } | null>(null)
  const [tries, setTries] = useState(0)

  const load = useCallback(async () => {
    try { setConnections(await getBankConnections()); setError('') } catch (err) { setError(errorMessage(err)) }
  }, [])
  useEffect(() => { void load() }, [load])

  // Enquanto um banco sincroniza, confere de novo a cada poucos segundos (por pouco tempo).
  const syncing = (connections ?? []).some(connection => connectionStatus(connection).tone === 'busy')
  useEffect(() => {
    if (!syncing || tries >= REFRESH_TRIES) return
    const id = setTimeout(() => { setTries(count => count + 1); void load() }, REFRESH_MS)
    return () => clearTimeout(id)
  }, [syncing, tries, load, connections])

  const connect = async (itemId?: string) => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { setSession({ token: (await createPluggyConnectToken(itemId)).access_token, updateItem: itemId }) }
    catch (err) { setError(errorMessage(err)) }
    finally { setBusy(false) }
  }

  const saveConnection = async (itemId: string, message: string) => {
    setSession(null)
    try { await registerBankConnection(itemId); setNotice(message); setTries(0); await load() }
    catch (err) { setError(errorMessage(err)) }
  }

  const disconnect = (connection: BankConnection) => confirmDestructive(
    `Desconectar ${connection.connector_name || 'o banco'}?`,
    'Paramos de buscar os dados desse banco. Os lançamentos que você já tem continuam.',
    'Desconectar',
    () => { void deleteBankConnection(connection.id).then(load).catch(err => setError(errorMessage(err))) },
  )

  const totals = connectionTotals(connections ?? [])
  const toneColor = (tone: ConnectionTone) => tone === 'ok' ? colors.income : tone === 'bad' ? colors.expense : tone === 'warn' ? AMBER : colors.muted
  const toneIcon = (tone: ConnectionTone) => tone === 'ok' ? 'check-circle' : tone === 'bad' ? 'alert-circle' : tone === 'warn' ? 'alert' : tone === 'busy' ? 'sync' : 'clock-outline'

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.row}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Voltar" style={styles.iconButton}><MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} /></Pressable>
          <Text style={styles.screenTitle}>Bancos conectados</Text>
        </View>

        {Platform.OS === 'web' ? (
          <EmptyState icon="cellphone" title="Disponível no aplicativo" description="A conexão com os bancos abre dentro do app do celular. Aqui na versão web você só vê o layout." />
        ) : null}

        {notice ? <Text style={styles.notice} accessibilityRole="alert">{notice}</Text> : null}
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {!connections && !error ? <ActivityIndicator color={colors.muted} style={{ marginTop: 24 }} /> : null}

        {totals.hasData ? (
          <View style={styles.totalCard}>
            <Text style={styles.totalLabel}>Dinheiro nas contas dos bancos</Text>
            <Text style={styles.totalValue} adjustsFontSizeToFit numberOfLines={1}>{brl(totals.assets)}</Text>
            {totals.cards > 0 ? <Text style={styles.hint}>Cartões em aberto: {brl(totals.cards)} · Saldo menos cartões: {brl(totals.net)}</Text> : null}
          </View>
        ) : null}

        {connections && connections.length === 0 ? (
          <View style={styles.trust}>
            <Text style={styles.trustTitle}>Antes de conectar</Text>
            {TRUST.map(item => (
              <View key={item.icon} style={styles.trustRow}>
                <MaterialCommunityIcons name={item.icon} size={22} color={colors.primary} />
                <Text style={styles.trustText}>{item.text}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {(connections ?? []).map(connection => {
          const status = connectionStatus(connection)
          const color = toneColor(status.tone)
          return (
            <View key={connection.id} style={styles.bank}>
              <View style={styles.bankHead}>
                {connection.connector_image ? <Image source={{ uri: connection.connector_image }} style={styles.logo} accessibilityIgnoresInvertColors /> : <View style={[styles.logo, styles.logoEmpty]}><MaterialCommunityIcons name="bank-outline" size={22} color={colors.primary} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{connection.connector_name || 'Banco'}</Text>
                  <View style={styles.statusRow}>
                    <MaterialCommunityIcons name={toneIcon(status.tone)} size={16} color={color} />
                    <Text style={[styles.status, { color }]} numberOfLines={2}>{status.label}</Text>
                  </View>
                </View>
              </View>
              {connection.accounts.map(account => (
                <View key={account.id} style={styles.accountRow}>
                  <Text style={styles.accountName} numberOfLines={1}>{accountLabel(account)}</Text>
                  <Text style={[styles.accountBalance, account.type === 'CREDIT' && { color: colors.expense }]}>{account.balance === null ? '—' : brl(account.balance)}</Text>
                </View>
              ))}
              {connection.accounts.length === 0 && status.tone === 'ok' ? <Text style={styles.sub}>Nenhuma conta encontrada neste banco.</Text> : null}
              <View style={styles.actions}>
                <Pressable onPress={() => void connect(connection.item_id)} accessibilityRole="button" accessibilityLabel={`Reconectar ${connection.connector_name}`} style={[styles.action, status.needsAction && { backgroundColor: colors.primary }]}>
                  <Text style={[styles.actionText, status.needsAction && { color: colors.onPrimary }]}>Reconectar</Text>
                </Pressable>
                <Pressable onPress={() => disconnect(connection)} accessibilityRole="button" accessibilityLabel={`Desconectar ${connection.connector_name}`} style={styles.action}>
                  <Text style={[styles.actionText, { color: colors.expense }]}>Desconectar</Text>
                </Pressable>
              </View>
            </View>
          )
        })}

        {Platform.OS !== 'web' && connections ? (
          <Pressable onPress={() => void connect()} disabled={busy} accessibilityRole="button" style={[styles.add, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color={colors.onPrimary} /> : <MaterialCommunityIcons name="plus" size={22} color={colors.onPrimary} />}
            <Text style={styles.addText}>{busy ? 'Preparando conexão…' : connections.length === 0 ? 'Conectar meu banco' : 'Conectar outro banco'}</Text>
          </Pressable>
        ) : null}
        {connections && connections.length === 0 ? <Text style={styles.hint}>Prefere não conectar? Você continua podendo lançar à mão ou importar o extrato.</Text> : null}
      </ScrollView>

      {session ? (
        <PluggyConnectModal
          token={session.token}
          updateItem={session.updateItem}
          onClose={() => setSession(null)}
          onSuccess={itemId => void saveConnection(itemId, 'Banco conectado. Estamos buscando seus dados.')}
          onError={(message, itemId) => {
            if (itemId) void saveConnection(itemId, '').then(() => setError(message))
            else { setSession(null); setError(message) }
          }}
        />
      ) : null}
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 44, height: 44, justifyContent: 'center' },
  screenTitle: { color: colors.text, fontSize: 24, fontWeight: '700' },
  notice: { color: colors.income, fontSize: 14, lineHeight: 20 },
  error: { color: colors.expense, fontSize: 14, lineHeight: 20 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  sub: { color: colors.muted, fontSize: 13 },
  totalCard: { backgroundColor: colors.primarySoft, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.primaryBorder, padding: 22, gap: 4 },
  totalLabel: { color: colors.muted, fontSize: 14 },
  totalValue: { color: colors.text, fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  trust: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 18, gap: 12 },
  trustTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trustText: { color: colors.muted, fontSize: 14, lineHeight: 20, flex: 1 },
  bank: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10, ...shadow },
  bankHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 14 },
  logoEmpty: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  status: { fontSize: 13, flex: 1 },
  accountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 32 },
  accountName: { color: colors.text, fontSize: 15, flex: 1 },
  accountBalance: { color: colors.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  add: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
})
