import { MaterialCommunityIcons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'
import { tap } from '../utils/haptics'

const ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], [',', '0', 'back']] as const

/** Aplica uma tecla ao texto do valor: dígito, vírgula (uma só; "0," se estiver vazio) ou apagar. Quem usa valida o resultado. */
export function applyAmountKey(text: string, key: string): string {
  if (key === 'back') return text.slice(0, -1)
  if (key === ',') return text.includes(',') ? text : (text === '' ? '0' : text) + ','
  if (!/^[0-9]$/.test(key)) return text
  if (text === '0') return key // sem zero à esquerda
  return text + key
}

/** Teclado numérico próprio, em grade, para digitar o valor com o polegar (sem o teclado do sistema cobrindo a tela). */
export function AmountKeypad({ onKey }: { onKey: (key: string) => void }) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  return (
    <View style={styles.pad} accessibilityLabel="Teclado numérico">
      {ROWS.map((row, index) => (
        <View key={index} style={styles.row}>
          {row.map(key => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={key === 'back' ? 'Apagar' : key === ',' ? 'Vírgula' : key}
              onPress={() => { tap(); onKey(key) }}
              onLongPress={key === 'back' ? () => { for (let i = 0; i < 14; i++) onKey('back') } : undefined}
              style={({ pressed }) => [styles.key, pressed && styles.pressed]}
            >
              {key === 'back' ? <MaterialCommunityIcons name="backspace-outline" size={24} color={colors.text} /> : <Text style={styles.keyText}>{key}</Text>}
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  pad: { gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', gap: 8 },
  key: { flex: 1, minHeight: 56, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.primarySoft, transform: [{ scale: 0.97 }] },
  keyText: { color: colors.text, fontSize: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
})
