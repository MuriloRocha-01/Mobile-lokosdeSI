import { StyleSheet, Text, View } from 'react-native'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { brl } from '../utils/format'
import type { NetWorth } from '../@types/api'

/** Patrimônio líquido: o que você tem (contas e investimentos) menos o que ainda deve no cartão.
 * Só aparece quando há algo além do saldo das contas (investimento ou dívida no cartão); senão repetiria o total. */
export function NetWorthCard({ worth }: { worth: NetWorth | null }) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  if (!worth || (worth.investments_total === 0 && worth.debts_total === 0)) return null
  return (
    <View style={styles.card} accessibilityLabel={`Patrimônio líquido ${brl(worth.net_worth)}`}>
      <Text style={styles.label}>Patrimônio líquido</Text>
      <Text style={[styles.value, worth.net_worth < 0 && { color: colors.expense }]} adjustsFontSizeToFit numberOfLines={1}>{brl(worth.net_worth)}</Text>
      <Line label="Contas e dinheiro" value={brl(worth.accounts_total)} styles={styles} />
      {worth.investments_total !== 0 ? <Line label="Investimentos" value={brl(worth.investments_total)} styles={styles} /> : null}
      {worth.debts.map(debt => <Line key={debt.card_id} label={`A pagar · ${debt.name}${debt.last_four ? ' ' + debt.last_four : ''}`} value={'− ' + brl(debt.total)} styles={styles} negative colors={colors} />)}
      <Text style={styles.hint}>Compras no crédito ainda não pagas (faturas abertas e parcelas futuras) contam como dívida.</Text>
    </View>
  )
}

function Line({ label, value, styles, negative, colors }: { label: string; value: string; styles: ReturnType<typeof createStyles>; negative?: boolean; colors?: ThemeColors }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel} numberOfLines={1}>{label}</Text>
      <Text style={[styles.lineValue, negative && colors ? { color: colors.expense } : null]}>{value}</Text>
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: 20, gap: 6 },
  label: { color: colors.muted, fontSize: 14 },
  value: { color: colors.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'], marginBottom: 6 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 28, alignItems: 'center' },
  lineLabel: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  lineValue: { color: colors.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  hint: { color: colors.faint, fontSize: 12, lineHeight: 17, marginTop: 4 },
})
