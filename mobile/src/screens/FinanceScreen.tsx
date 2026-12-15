import { SpendingChart } from '../components/SpendingChart'
import { CategoryBadge } from '../components/CategoryBadge'
import { transactionSections } from '../utils/transactionSections'
import { TransactionDayHeader } from '../components/TransactionDayHeader'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, SectionList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ExtratoType } from '../utils/calendarUtils'
import { errorMessage, getFinanceOverview, getCards, getCycleSummary, listTransactions } from '../services/api'
import { readCache, writeCache } from '../services/cache'
import { Chip } from '../components/Chip'
import { useProfile } from '../hooks/profile'
import { cardLabel } from '../utils/payment'
import { dateBr } from '../utils/calendarUtils'
import { NoticeBanner } from '../components/NoticeBanner'
import { TransactionRow } from '../components/TransactionRow'
import { brl, monthTitle, todayIso } from '../utils/format'
import { tap } from '../utils/haptics'
import { IridescentBackdrop } from '../components/IridescentBackdrop'
import { AnimatedLetters } from '../components/AnimatedLetters'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { Carousel } from '../components/Carousel'
import { EmptyState } from '../components/EmptyState'
import { radius, shadow } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { confirmDeleteTransaction, toggleTransactionStatus } from '../utils/transactionActions'
import type { FinanceOverview, FinanceCard, FinanceSummary, Transaction } from '../@types/api'

interface Props {
  /** Muda depois de cada transação nova/editada/apagada: a lista busca de novo. */
  refreshKey: number
  /** Frase de confirmação ("Despesa de R$ 12,50 salva"), mostrada por alguns segundos. */
  notice: string
  onOpenCategory: (categoryId: number, from?: string, to?: string, cardId?: number) => void
  onOpenPlanning: () => void
  onOpenAccount: () => void
  onNew: () => void
  /** Tocou numa transação: abre pra ver/editar (valor, descrição, repetição...). */
  onEdit: (transaction: Transaction) => void
  /** Tocou em "Saldo atual": os detalhes do saldo e do mês. */
  onOpenBalance: (cardId?: number) => void
  /** Tocou em Receitas/Despesas (ou "Ver tudo"): abre o Extrato já filtrado. */
  onOpenExtrato: (type: ExtratoType, cardId?: number, from?: string, to?: string) => void
}

export const FAB_SIZE = 60

/** Aba "Finanças": o resumo do mês (os três cartões abrem os detalhes), as últimas transações e o botão "+" para lançar. */
export function FinanceScreen({ refreshKey, notice, onNew, onOpenPlanning, onOpenAccount, onOpenCategory, onEdit, onOpenBalance, onOpenExtrato }: Props) {
  const { colors, mode } = useTheme()
  const styles = createStyles(colors, mode === 'dark')
  const insets = useSafeAreaInsets()
  const { profile } = useProfile()
  const [overview, setOverview] = useState<FinanceOverview | null>(null)
  const [cards, setCards] = useState<FinanceCard[]>([])
  const [cardId, setCardId] = useState<number>()
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [items, setItems] = useState<Transaction[] | null>(null)
  const [chartRevision, setChartRevision] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const request = useRef(0)
  // De qual cartão é o que está na tela: trocar de cartão limpa a tela; recarregar o mesmo mantém (sem piscar o "carregando").
  const shown = useRef<string | null>(null)
  const load = useCallback(async () => {
    const current = ++request.current
    const key = `finance:${cardId ?? 'all'}`
    if (shown.current !== key) { setSummary(null); setItems(null) }
    setError('')
    let arrived = false
    // Abre com a última resposta guardada enquanto a nova vem do servidor.
    void readCache<{ overview: FinanceOverview; cards: FinanceCard[]; summary: FinanceSummary; items: Transaction[] }>(key).then(saved => {
      if (!saved || arrived || current !== request.current) return
      shown.current = key
      setOverview(saved.overview); setCards(saved.cards); setSummary(saved.summary); setItems(saved.items)
    })
    try {
      const [nextSummary, page, nextCards, nextOverview] = await Promise.all([getCycleSummary(todayIso(), cardId), listTransactions({ limit: 15, card_id: cardId }), getCards(todayIso()), getFinanceOverview(todayIso())])
      arrived = true
      if (current !== request.current) return
      shown.current = key
      setOverview(nextOverview)
      setCards(nextCards)
      setSummary(nextSummary)
      setItems(page.items)
      setChartRevision(value => value + 1)
      writeCache(key, { overview: nextOverview, cards: nextCards, summary: nextSummary, items: page.items })
    } catch (err) {
      if (current === request.current) setError(errorMessage(err))
    }
  }, [cardId, profile.cycle_day])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  async function onRefresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const open = (action: () => void) => () => {
    tap()
    action()
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.welcome}>
        <Pressable accessibilityRole="button" accessibilityLabel="Abrir meu perfil" onPress={onOpenAccount} style={styles.avatar}>
          {profile.photo ? <Image source={{ uri: profile.photo }} style={styles.avatarImage} /> : <Text style={styles.avatarLetter}>{profile.name.charAt(0).toUpperCase()}</Text>}
        </Pressable>
        <View style={{ flex: 1 }}><Text style={styles.welcomeDate}>{dateBr(todayIso())}</Text><AnimatedLetters text={'Olá, ' + profile.name.split(' ')[0]} style={styles.greeting} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Consultar extrato" onPress={() => onOpenExtrato('all', cardId)} style={styles.headerAction}><MaterialCommunityIcons name="text-box-search-outline" size={24} color={colors.text} /></Pressable>
      </View>
      <Text style={styles.subtitle}>{summary?.start && summary.end ? 'Ciclo · ' + dateBr(summary.start) + ' a ' + dateBr(summary.end) : ' '}</Text>

      {cards.length > 0 ? <Carousel
        data={[null, ...cards]}
        keyExtractor={(card) => String(card?.id ?? 'all')}
        peek={64}
        gap={10}
        initialPage={Math.max(0, cards.findIndex(card => card.id === cardId) + 1)}
        onPageChange={(index) => { tap(); setCardId(index === 0 ? undefined : cards[index - 1]?.id) }}
        renderItem={(card) => (
          <View style={styles.cardTile} accessibilityLabel={card ? cardLabel(card) : 'Todos os cartões'}>
            <MaterialCommunityIcons name={card ? 'credit-card-outline' : 'credit-card-multiple-outline'} size={24} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.cardTileTitle} numberOfLines={1}>{card ? card.name : 'Todos os cartões'}</Text>
              <Text style={styles.cardTileSub} numberOfLines={1}>{card ? (card.last_four ? '•••• ' + card.last_four : 'Sem final informado') : cards.length === 1 ? '1 cartão' : cards.length + ' cartões'}</Text>
            </View>
            {card && card.expense !== undefined ? <Text style={styles.cardTileValue} numberOfLines={1}>{brl(card.expense)}</Text> : null}
          </View>
        )}
      /> : null}
      <Pressable onPress={open(() => onOpenBalance(cardId))} accessibilityRole="button" accessibilityLabel="Ver detalhes do saldo" style={({ pressed }) => [styles.balanceCard, pressed && styles.pressed]}>
        {mode === 'dark' ? <IridescentBackdrop /> : null}
        <View style={styles.cardTop}>
          <Text style={styles.balanceLabel}>Saldo realizado</Text>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colors.faint} />
        </View>
        <AnimatedNumber value={summary?.balance} style={styles.balance} adjustsFontSizeToFit numberOfLines={1} />
        <View style={styles.balanceFooter}><Text style={styles.balanceHint}>Ver detalhes do saldo</Text><MaterialCommunityIcons name="arrow-top-right" size={18} color={colors.primary} /></View>
      </Pressable>

      {overview && cardId === undefined && <View style={styles.sectionRow}><Text style={styles.welcomeDate}>Reservado: {brl(overview.reserved)}</Text><Text style={[styles.welcomeDate, { color: overview.available < 0 ? colors.expense : colors.income }]}>Livre: {brl(overview.available)}</Text></View>}
      <View style={styles.pair}>
        <Pressable onPress={open(() => onOpenExtrato('income', cardId, summary?.start, summary?.end))} accessibilityRole="button" accessibilityLabel="Ver as receitas do mês" style={({ pressed }) => [styles.miniCard, { borderColor: `${colors.income}40` }, pressed && styles.pressed]}>
          <View style={styles.miniHead}>
            <MaterialCommunityIcons name="arrow-down-circle" size={18} color={colors.income} />
            <Text style={styles.cardLabel}>Receitas</Text>
            <MaterialCommunityIcons name="chevron-right" size={18} color={colors.faint} style={styles.miniChevron} />
          </View>
          <AnimatedNumber value={summary?.income} style={[styles.miniValue, { color: colors.income }]} adjustsFontSizeToFit numberOfLines={1} />
        </Pressable>
        <Pressable onPress={open(() => onOpenExtrato('expense', cardId, summary?.start, summary?.end))} accessibilityRole="button" accessibilityLabel="Ver as despesas do mês" style={({ pressed }) => [styles.miniCard, { borderColor: `${colors.expense}40` }, pressed && styles.pressed]}>
          <View style={styles.miniHead}>
            <MaterialCommunityIcons name="arrow-up-circle" size={18} color={colors.expense} />
            <Text style={styles.cardLabel}>Despesas</Text>
            <MaterialCommunityIcons name="chevron-right" size={18} color={colors.faint} style={styles.miniChevron} />
          </View>
          <AnimatedNumber value={summary?.expense} style={[styles.miniValue, { color: colors.expense }]} adjustsFontSizeToFit numberOfLines={1} />
        </Pressable>
      </View>

      {summary && summary.expenses_by_category.length > 0 && <View style={styles.categoriesCard}>
        <View style={styles.sectionRow}><Text style={styles.section}>Onde você gastou</Text><Text style={styles.welcomeDate}>Neste ciclo</Text></View>
        <View style={styles.distribution}>{summary.expenses_by_category.filter(share => share.total > 0).map(share => <View key={share.category_id} style={{ flex: share.total, backgroundColor: share.color, height: 7 }} />)}</View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 20, paddingVertical: 8 }}>
          {summary.expenses_by_category.map(share => <Pressable key={share.category_id} accessibilityRole="button" accessibilityLabel={'Ver gastos em ' + share.name} onPress={() => onOpenCategory(share.category_id, summary.start, summary.end, cardId)} style={styles.categoryTile}>
            <View style={[styles.categoryIcon, { backgroundColor: share.color + '18' }]}><CategoryBadge icon={share.icon} color={share.color} size={23} /></View>
            <Text style={styles.categoryTileName} numberOfLines={1}>{share.name}</Text><Text style={styles.categoryTileValue}>{brl(share.total)}</Text>
          </Pressable>)}
        </ScrollView>
      </View>}
      <Pressable accessibilityRole="button" onPress={onOpenPlanning} style={styles.categoriesCard}>
        <View style={styles.sectionRow}><Text style={styles.section}>Planejamento</Text><MaterialCommunityIcons name="calendar-clock-outline" size={22} color={colors.text} /></View>
        <Text style={styles.welcomeDate}>Contas · assinaturas · metas · previsão →</Text>
      </Pressable>
      <SpendingChart cardId={cardId} refreshKey={chartRevision} />

      <View style={styles.sectionRow}>
        <Text style={styles.section}>Últimas transações</Text>
        <Pressable onPress={open(() => onOpenExtrato('all', cardId))} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.seeAll}>Ver tudo</Text>
        </Pressable>
      </View>
    </View>
  )

  return (
    <View style={styles.screen}>
      <SectionList
        sections={transactionSections(items ?? [])}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <TransactionDayHeader date={section.date} />}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <TransactionRow item={item} onPress={() => onEdit(item)} onLongPress={() => confirmDeleteTransaction(item, () => void load(), setError)} onToggleStatus={() => toggleTransactionStatus(item, () => void load(), setError)} onDelete={() => confirmDeleteTransaction(item, () => void load(), setError)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          items === null && !error ? (
            <ActivityIndicator color={colors.muted} style={styles.center} />
          ) : error ? (
            <Pressable onPress={() => void load()} style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <Text style={styles.errorAction}>Tocar para tentar de novo</Text>
            </Pressable>
          ) : (
            <EmptyState icon="wallet-plus-outline" animation="walletAddMoney" title="Tudo começa com um lançamento" description="Registre sua primeira receita ou despesa e acompanhe seu dinheiro por aqui." action="Adicionar transação" onAction={onNew} />
          )
        }
        contentContainerStyle={[styles.list, { paddingTop: insets.top + 24, paddingBottom: FAB_SIZE + 48 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.muted} colors={[colors.muted]} progressBackgroundColor={colors.card} />}
      />

      <NoticeBanner notice={notice} />

      <Pressable
        onPress={() => {
          tap()
          onNew()
        }}
        accessibilityRole="button"
        accessibilityLabel="Nova transação"
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
      >
        <MaterialCommunityIcons name="plus" size={30} color={colors.onPrimary} />
      </Pressable>
    </View>
  )
}

const createStyles = (colors: ThemeColors, dark: boolean) => StyleSheet.create({
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.cardHigh, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: 46, height: 46, borderRadius: 23 }, avatarLetter: { color: colors.text, fontSize: 22, fontWeight: '600' },
  welcomeDate: { color: colors.muted, fontSize: 12 }, greeting: { color: colors.text, fontSize: 19, fontWeight: '600', marginTop: 4 }, headerAction: { padding: 12 },
  cardTile: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  cardTileTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  cardTileSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  cardTileValue: { color: colors.expense, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  balanceLabel: { color: colors.muted, fontSize: 14 }, balanceHint: { color: colors.faint, fontSize: 12 }, balanceFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 },
  categoriesCard: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 16, gap: 14 },
  distribution: { flexDirection: 'row', borderRadius: 8, overflow: 'hidden', gap: 2 },
  categoryTile: { width: 82, alignItems: 'center', gap: 7 }, categoryIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  categoryTileName: { color: colors.muted, fontSize: 11 }, categoryTileValue: { color: colors.text, fontSize: 12, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20 },
  header: { gap: 16, marginBottom: 14 },
  title: { color: colors.text, fontSize: 30, fontWeight: dark ? '500' : '700' },
  subtitle: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  welcomeText: { flex: 1 },
  avatarText: { color: colors.primary, fontWeight: '700', fontSize: 18 },
  monthPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: -4 },
  pressed: { opacity: 0.75 },
  balanceCard: { overflow: 'hidden', minHeight: dark ? 174 : undefined, justifyContent: 'flex-end', backgroundColor: colors.primarySoft, padding: 24, borderWidth: 1, borderColor: dark ? colors.border : colors.primaryBorder, borderRadius: dark ? 22 : radius.xl },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { color: colors.muted, fontSize: 14 },
  cardHint: { color: dark ? colors.text : colors.faint, fontSize: 12, marginTop: 6 },
  balance: { color: colors.text, fontSize: 36, fontWeight: dark ? '400' : '700', marginTop: 4, fontVariant: ['tabular-nums'] },
  pair: { flexDirection: 'row', gap: 12 },
  miniCard: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderWidth: dark ? 0 : 1, ...(dark ? {} : shadow) },
  miniHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniChevron: { marginLeft: 'auto' },
  miniValue: { fontSize: 16, fontWeight: '700', marginTop: 10, fontVariant: ['tabular-nums'] },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  section: { color: colors.text, fontSize: 18, fontWeight: '600' },
  seeAll: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  center: { marginTop: 32 },
  empty: { color: colors.faint, fontSize: 15, textAlign: 'center', marginTop: 28, paddingHorizontal: 24, lineHeight: 22 },
  errorBox: { marginTop: 16, padding: 14, borderRadius: radius.md, backgroundColor: colors.card },
  errorText: { color: colors.expense, fontSize: 14, lineHeight: 20 },
  errorAction: { color: colors.muted, fontSize: 13, marginTop: 6 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: colors.primary,
    shadowOpacity: dark ? 0 : 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  fabPressed: { transform: [{ scale: 0.94 }] },
})