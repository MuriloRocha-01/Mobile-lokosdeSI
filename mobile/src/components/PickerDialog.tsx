import { MaterialCommunityIcons } from '@expo/vector-icons'
import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { tap } from '../utils/haptics'
import { radius } from '../config/theme'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'

interface ShellProps {
  visible: boolean
  title: string
  onClose: () => void
  /** Botão da direita ("OK"). Sem ele, só aparece "Cancelar". */
  onConfirm?: () => void
  confirmLabel?: string
  confirmDisabled?: boolean
  children: ReactNode
}

/** Caixa de diálogo centralizada (título, conteúdo, "Cancelar" e opcionalmente "OK"). Base das escolhas da agenda. */
export function DialogShell({ visible, title, onClose, onConfirm, confirmLabel = 'OK', confirmDisabled = false, children }: ShellProps) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  return (
    // `onRequestClose` (botão voltar do Android) fecha só o diálogo, sem passar pelo "voltar" do app.
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={styles.scroll}>{children}</ScrollView>
          <View style={styles.actions}>
            <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8} style={styles.action}>
              <Text style={styles.actionText}>Cancelar</Text>
            </Pressable>
            {onConfirm && (
              <Pressable onPress={onConfirm} disabled={confirmDisabled} accessibilityRole="button" accessibilityState={{ disabled: confirmDisabled }} hitSlop={8} style={[styles.action, confirmDisabled && { opacity: 0.4 }]}>
                <Text style={styles.actionText}>{confirmLabel}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  )
}

export interface DialogOption<T extends string | number | null> {
  id: T
  label: string
  /** Complemento em cinza ao lado do nome ("(ter.)", "(09:00)"). */
  hint?: string
  /** Põe um divisor acima desta opção. */
  separated?: boolean
  /** Seta no lugar do visto: a opção abre outra escolha ("Personalizado"). */
  opens?: boolean
}

interface OptionProps<T extends string | number | null> {
  visible: boolean
  title: string
  options: DialogOption<T>[]
  value: T
  onSelect: (id: T) => void
  onClose: () => void
}

/** Lista de opções com o visto na escolhida; tocar numa opção já escolhe e fecha. */
export function OptionDialog<T extends string | number | null>({ visible, title, options, value, onSelect, onClose }: OptionProps<T>) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  return (
    <DialogShell visible={visible} title={title} onClose={onClose}>
      {options.map((option) => {
        const selected = option.id === value && !option.opens
        return (
          <View key={String(option.id)}>
            {option.separated && <View style={styles.divider} />}
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                tap()
                onSelect(option.id)
              }}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <Text style={[styles.optionText, selected && styles.selectedText]} numberOfLines={2}>
                {option.label}
                {option.hint ? <Text style={styles.hint}> {option.hint}</Text> : null}
              </Text>
              {selected && <MaterialCommunityIcons name="check" size={24} color={colors.primary} />}
              {option.opens && <MaterialCommunityIcons name="chevron-right" size={22} color={colors.faint} />}
            </Pressable>
          </View>
        )
      })}
    </DialogShell>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', paddingHorizontal: 28 },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, paddingTop: 24, paddingHorizontal: 22, paddingBottom: 14, maxHeight: '86%', borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  scroll: { flexGrow: 0 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pressed: { opacity: 0.6 },
  optionText: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '600' },
  selectedText: { color: colors.primary },
  hint: { color: colors.faint, fontWeight: '500' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  action: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.primary, fontSize: 16, fontWeight: '700' },
})
