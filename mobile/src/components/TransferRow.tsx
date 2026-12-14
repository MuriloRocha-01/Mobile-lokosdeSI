import { MaterialCommunityIcons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { brl } from '../utils/format'
import type { FinanceTransfer } from '../@types/api'

/** Uma transferência no extrato: dinheiro que mudou de conta. Valor em cor neutra, pois não é receita nem despesa. */
export function TransferRow({ transfer, fromName, toName, onPress, onLongPress }: { transfer: FinanceTransfer; fromName: string; toName: string; onPress?: () => void; onLongPress?: () => void }) {
  const { colors, mode } = useTheme()
  const dark = mode === 'dark'
  const styles = createStyles(colors, dark)
  const pending = transfer.status === 'pending'
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={400} accessibilityRole="button" accessibilityLabel={`Transferência de ${brl(transfer.amount)} de ${fromName} para ${toName}${pending ? ', agendada' : ''}. Toque para editar, segure para desfazer.`} style={styles.row}>
      <View style={styles.icon}><MaterialCommunityIcons name="swap-horizontal" size={22} color={colors.text} /></View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{fromName} → {toName}</Text>
        <Text style={styles.meta} numberOfLines={1}>{transfer.description || 'Transferência entre contas'}</Text>
      </View>
      <View style={styles.trailing}>
        <Text style={styles.amount}>{brl(transfer.amount)}</Text>
        <Text style={styles.meta}>{transfer.time ?? 'Sem horário'}</Text>
        <Text style={[styles.meta, pending && { color: colors.expense }]}>{pending ? 'Agendada' : 'Transferida'}</Text>
      </View>
    </Pressable>
  )
}

const createStyles = (colors: ThemeColors, dark: boolean) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: dark ? 12 : 14, paddingHorizontal: dark ? 0 : 14, backgroundColor: dark ? colors.bg : colors.card, borderRadius: dark ? 0 : 20, marginBottom: dark ? 0 : 8 },
  icon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  body: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 16, fontWeight: dark ? '400' : '600' },
  meta: { color: colors.faint, fontSize: 12, marginTop: 2 },
  trailing: { alignItems: 'flex-end', maxWidth: '45%', gap: 4 },
  amount: { color: colors.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
