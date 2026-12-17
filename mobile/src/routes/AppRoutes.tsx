import { PlanningScreen } from '../screens/PlanningScreen'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, AppState, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NotificationResponse } from 'expo-notifications'
import { useAuth } from '../hooks/useAuth'
import { ProfileProvider } from '../hooks/profile'
import { DEFAULT_EXTRATO } from '../utils/calendarUtils'
import type { ExtratoFilter, ExtratoType } from '../utils/calendarUtils'
import type { IconName } from '../utils/categoryIcons'
import { getReminderAccount, remindersSupported, syncReminders } from '../services/reminders'
import { ScreenTransition } from '../components/ScreenTransition'
import { refreshWidgets } from '../services/widgets'
import { parseWidgetLink } from '../services/widgets/model'
import { AccountScreen } from '../screens/AccountScreen'
import { AccountsScreen } from '../screens/AccountsScreen'
import { BankConnectionsScreen } from '../screens/BankConnectionsScreen'
import { AgendaScreen } from '../screens/AgendaScreen'
import { BalanceDetailsScreen } from '../screens/BalanceDetailsScreen'
import { ExtratoScreen } from '../screens/ExtratoScreen'
import { FinanceScreen } from '../screens/FinanceScreen'
import { LoginScreen } from '../screens/LoginScreen'
import { NewAgendaItemScreen } from '../screens/NewAgendaItemScreen'
import { NewTransactionScreen } from '../screens/NewTransactionScreen'
import { TransactionDetailsScreen } from '../screens/TransactionDetailsScreen'
import { ImportStatementScreen } from '../screens/ImportStatementScreen'
import { BankAutomationScreen } from '../screens/BankAutomationScreen'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import type { TransactionType, Transaction } from '../@types/api'

type Tab = 'financas' | 'extrato' | 'agenda' | 'conta'
type Creating = 'transacao' | 'agenda' | null

const TABS: { id: Tab; label: string; on: IconName; off: IconName }[] = [
  { id: 'financas', label: 'Finanças', on: 'wallet', off: 'wallet-outline' },
  { id: 'extrato', label: 'Extrato', on: 'receipt-text', off: 'receipt-text-outline' },
  { id: 'agenda', label: 'Agenda', on: 'calendar-check', off: 'calendar-check-outline' },
  { id: 'conta', label: 'Conta', on: 'account-circle', off: 'account-circle-outline' },
]

/** Depois do login: a barra de abas e, por cima, as telas de "novo" quando o + é tocado. */
function Main() {
  const { colors, mode } = useTheme()
  const styles = createStyles(colors, mode === 'dark')
  const insets = useSafeAreaInsets()
  const [initialRecurrence, setInitialRecurrence] = useState<'none' | 'monthly'>('none')
  const [initialType, setInitialType] = useState<TransactionType>('expense')
  const [tab, setTab] = useState<Tab>('financas')
  const [creating, setCreating] = useState<Creating>(null)
  const [agendaDay, setAgendaDay] = useState<string | undefined>(undefined)
  /** Transação tocada na lista, para ver/editar (valor, descrição, repetição...); null = nenhuma aberta. */
  const [editMode, setEditMode] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  /** O filtro do Extrato mora aqui (e não na tela): abrir a edição troca a tela inteira e desmonta as abas. */
  const [extrato, setExtrato] = useState<ExtratoFilter>(DEFAULT_EXTRATO)
  const [balanceCardId, setBalanceCardId] = useState<number>()
  const [balanceOpen, setBalanceOpen] = useState(false)
  const [planningOpen, setPlanningOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [banksOpen, setBanksOpen] = useState(false)
  const [integration, setIntegration] = useState<'import' | 'automation' | null>(null)
  const [financeKey, setFinanceKey] = useState(0)
  const [agendaKey, setAgendaKey] = useState(0)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!remindersSupported) return
    const Notifications: typeof import('expo-notifications') = require('expo-notifications')
    const openNotification = (response: NotificationResponse | null) => {
      const data = response?.notification.request.content.data
      if (!data || data.account !== getReminderAccount()) return
      if (data.screen === 'agenda' || data.screen === 'financas') {
        setCreating(null); setEditingTransaction(null); setEditMode(false); setBalanceOpen(false); setPlanningOpen(false); setIntegration(null)
        setTab(data.screen)
        void Notifications.clearLastNotificationResponseAsync()
      }
    }
    const listener = Notifications.addNotificationResponseReceivedListener(openNotification)
    void Notifications.getLastNotificationResponseAsync().then(openNotification)
    return () => listener.remove()
  }, [])

  useEffect(() => { void refreshWidgets().catch(() => {}) }, [financeKey])
  useEffect(() => {
    const open = (url: string | null) => {
      const action = url && parseWidgetLink(url)
      if (!action) return
      setCreating(null); setEditingTransaction(null); setEditMode(false); setBalanceOpen(false); setPlanningOpen(false); setIntegration(null)
      if ('type' in action) { setInitialRecurrence('none'); setInitialType(action.type); setCreating('transacao') }
      else if ('date' in action) {
        setExtrato({ type: 'all', period: 'custom', from: action.date, to: action.date }); setTab('extrato')
      } else setTab('financas')
    }
    const listener = Linking.addEventListener('url', event => open(event.url))
    void Linking.getInitialURL().then(open).catch(() => {})
    // Atalhos ao segurar o ícone do app no Android: usam os mesmos destinos dos botões do widget.
    let shortcuts: { remove: () => void } | undefined
    if (Platform.OS === 'android') {
      try {
        const QuickActions: typeof import('expo-quick-actions') = require('expo-quick-actions')
        const run = (action: { id: string } | undefined) => { if (action?.id === 'expense' || action?.id === 'income') open('ecossistema://widget/' + action.id) }
        void QuickActions.setItems([{ id: 'expense', title: '+ Despesa' }, { id: 'income', title: '+ Receita' }]).catch(() => {})
        run(QuickActions.initial)
        shortcuts = QuickActions.addListener(run)
      } catch { /* sem o módulo nativo (ex.: Expo Go antigo): os atalhos simplesmente não aparecem */ }
    }
    return () => { listener.remove(); shortcuts?.remove() }
  }, [])

  // Reagenda os lembretes: ao entrar, sempre que o app volta para a tela e depois de qualquer mudança na agenda.
  useEffect(() => {
    void syncReminders()
  }, [agendaKey, financeKey])
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') { void syncReminders(); setFinanceKey(key => key + 1) }
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(() => { setFinanceKey(key => key + 1); setAgendaKey(key => key + 1); schedule() }, next.getTime() - now.getTime() + 1000)
    }
    schedule()
    return () => clearTimeout(timer)
  }, [])

  // O botão "voltar" do Android fecha a tela de "novo"/edição/detalhes em vez de sair do app.
  useEffect(() => {
    if (!creating && !editingTransaction && !balanceOpen && !planningOpen && !integration && !accountsOpen && !banksOpen) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editMode) { setEditMode(false); return true }
      setCreating(null)
      setEditingTransaction(null)
      setBalanceOpen(false)
      setPlanningOpen(false)
      setAccountsOpen(false)
      setBanksOpen(false)
      setIntegration(null)
      return true
    })
    return () => subscription.remove()
  }, [creating, editingTransaction, balanceOpen, editMode, planningOpen, integration, accountsOpen, banksOpen])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(id)
  }, [notice])

  const onSaved = useCallback((kind: Exclude<Creating, null>, message: string) => {
    setCreating(null)
    setNotice(message)
    if (kind === 'transacao') setFinanceKey((key) => key + 1)
    else setAgendaKey((key) => key + 1)
  }, [])

  const agendaChanged = useCallback(() => setAgendaKey((key) => key + 1), [])

  /** Receitas/Despesas/"Ver tudo" da tela Finanças: vai para o Extrato já filtrado, no mês atual. */
  const openExtrato = useCallback((type: ExtratoType, cardId?: number, from?: string, to?: string) => {
    setExtrato({ type, cardId, status: type === 'all' ? undefined : 'settled', period: from && to ? 'custom' : 'month', from, to })
    setTab('extrato')
  }, [])

  if (banksOpen) return <ScreenTransition><BankConnectionsScreen onClose={() => { setBanksOpen(false); setFinanceKey(key => key + 1) }} /></ScreenTransition>
  if (accountsOpen) return <ScreenTransition><AccountsScreen onClose={() => setAccountsOpen(false)} onChanged={() => setFinanceKey(key => key + 1)} /></ScreenTransition>
  if (planningOpen) return <ScreenTransition><PlanningScreen onClose={() => setPlanningOpen(false)} onChanged={() => setFinanceKey(key => key + 1)} onOpen={item => { setPlanningOpen(false); setEditingTransaction(item) }} onNew={() => { setPlanningOpen(false); setInitialType('expense'); setInitialRecurrence('monthly'); setCreating('transacao') }} /></ScreenTransition>
  if (balanceOpen) return <ScreenTransition><BalanceDetailsScreen cardId={balanceCardId} onOpenCard={(cardId, from, to) => { setBalanceOpen(false); openExtrato('expense', cardId, from, to) }} onClose={() => setBalanceOpen(false)} onOpenCategory={(categoryId, month, from, to) => {
    setExtrato({ type: 'expense', status: 'settled', period: from && to ? 'custom' : 'month', month, from, to, categoryId, cardId: balanceCardId })
    setBalanceOpen(false)
    setTab('extrato')
  }} /></ScreenTransition>
  if (integration === 'import') return <ScreenTransition><ImportStatementScreen onClose={() => { setIntegration(null); setFinanceKey(key => key + 1) }} /></ScreenTransition>
  if (integration === 'automation') return <ScreenTransition><BankAutomationScreen onClose={() => setIntegration(null)} /></ScreenTransition>
  if (editingTransaction && !editMode) return <ScreenTransition><TransactionDetailsScreen transaction={editingTransaction} onClose={() => setEditingTransaction(null)} onEdit={() => setEditMode(true)} onChanged={item => { setEditingTransaction(item); setFinanceKey(key => key + 1) }} onDeleted={() => { setEditingTransaction(null); setFinanceKey(key => key + 1); setNotice('Lançamento excluído') }} /></ScreenTransition>
  if (creating === 'transacao' || editingTransaction)
    return (
      <ScreenTransition><NewTransactionScreen
        key={editingTransaction?.id ?? initialType}
        initialType={initialType}
        initialRecurrence={initialRecurrence}
        transaction={editingTransaction}
        onClose={() => {
          setCreating(null)
          setEditMode(false)
        }}
        onSaved={(message) => {
          setEditMode(false)
          setEditingTransaction(null)
          onSaved('transacao', message)
        }}
      /></ScreenTransition>
    )
  if (creating === 'agenda') return <ScreenTransition><NewAgendaItemScreen initialDate={agendaDay} onClose={() => setCreating(null)} onSaved={(message) => onSaved('agenda', message)} /></ScreenTransition>

  return (
    <View style={styles.root}>
      <View style={styles.body}>
        <ScreenTransition key={tab}>
        {tab === 'financas' ? (
          <FinanceScreen
            refreshKey={financeKey}
            notice={notice}
            onNew={() => { setInitialRecurrence('none'); setInitialType('expense'); setCreating('transacao') }}
            onEdit={setEditingTransaction}
            onOpenBalance={(cardId) => { setBalanceCardId(cardId); setBalanceOpen(true) }}
            onOpenExtrato={openExtrato}
            onOpenAccount={() => setTab('conta')}
            onOpenPlanning={() => setPlanningOpen(true)}
            onOpenCategory={(categoryId, from, to, cardId) => { setExtrato({ type: 'expense', status: 'settled', categoryId, cardId, period: from && to ? 'custom' : 'month', from, to }); setTab('extrato') }}
          />
        ) : tab === 'extrato' ? (
          <ExtratoScreen filter={extrato} onFilterChange={setExtrato} refreshKey={financeKey} notice={notice} onEdit={setEditingTransaction} onTransfersChanged={() => setFinanceKey(key => key + 1)} />
        ) : tab === 'agenda' ? (
          <AgendaScreen refreshKey={agendaKey} notice={notice} onNew={(day) => { setAgendaDay(day); setCreating('agenda') }} onChanged={agendaChanged} />
        ) : (
          <AccountScreen onRemindersChanged={agendaChanged} onImport={() => setIntegration('import')} onBankAutomation={() => setIntegration('automation')} onAccounts={() => setAccountsOpen(true)} onBanks={() => setBanksOpen(true)} />
        )}
        </ScreenTransition>
      </View>
      <View style={[styles.tabBar, { paddingBottom: mode === 'dark' ? 8 : Math.max(insets.bottom, 10), marginBottom: mode === 'dark' ? Math.max(insets.bottom, 12) : 0 }]} accessibilityRole="tablist">
        {TABS.map((item) => {
          const active = tab === item.id
          return (
            <Pressable key={item.id} onPress={() => setTab(item.id)} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: active }} style={styles.tab}>
              <View style={[styles.tabIcon, active && styles.tabIconActive]}><MaterialCommunityIcons name={active ? item.on : item.off} size={23} color={active ? (mode === 'dark' ? colors.onPrimary : colors.primary) : colors.faint} /></View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function AppRoutes() {
  const { colors, mode } = useTheme()
  const styles = createStyles(colors, mode === 'dark')
  const { status, server, user } = useAuth()
  if (status === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.muted} />
      </View>
    )
  }
  return status === 'authenticated' ? <ProfileProvider key={server + '|' + user?.id}><Main /></ProfileProvider> : <LoginScreen />
}

const createStyles = (colors: ThemeColors, dark: boolean) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, minHeight: 0 },
  loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  tabBar: { marginHorizontal: dark ? 20 : 0, borderRadius: dark ? 32 : 0, flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: dark ? 0 : 1, borderTopColor: colors.border, paddingHorizontal: 12, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4, gap: 4, minHeight: 60 },
  tabLabel: { color: colors.faint, fontSize: 12, fontWeight: '600' },
  tabLabelActive: { color: colors.primary, fontWeight: '700' },
  tabIcon: { width: 52, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tabIconActive: { backgroundColor: dark ? colors.primary : colors.primarySoft },
})
