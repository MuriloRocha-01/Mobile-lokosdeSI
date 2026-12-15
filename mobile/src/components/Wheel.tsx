import { useEffect, useRef } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { tap } from '../utils/haptics'
import type { ThemeColors } from '../config/theme'
import { useTheme } from '../hooks/useTheme'

export const WHEEL_ITEM_HEIGHT = 48
const VISIBLE_ROWS = 5

interface Props {
  items: string[]
  index: number
  onChange: (index: number) => void
  width: number
  accessibilityLabel: string
}

/** Uma coluna de "roleta": arrasta e a linha do meio é a escolhida (como no seletor de data do celular). Tocar numa linha também escolhe. */
export function Wheel({ items, index, onChange, width, accessibilityLabel }: Props) {
  const { colors } = useTheme()
  const styles = createStyles(colors)
  const ref = useRef<ScrollView>(null)
  const current = useRef(index)
  const pad = WHEEL_ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2)

  // Posiciona na escolha ao abrir e quando ela muda por fora (ex.: o dia 31 volta para 28 ao trocar o mês).
  useEffect(() => {
    current.current = index
    const timer = setTimeout(() => ref.current?.scrollTo({ y: index * WHEEL_ITEM_HEIGHT, animated: false }), 0)
    return () => clearTimeout(timer)
  }, [index, items.length])

  function settle(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.min(items.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT)))
    if (next !== current.current) {
      current.current = next
      tap()
      onChange(next)
    }
  }

  return (
    <View style={[styles.wheel, { width }]} accessibilityLabel={accessibilityLabel} accessibilityRole="adjustable" accessibilityValue={{ text: items[index] }}>
      <View pointerEvents="none" style={styles.band} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ITEM_HEIGHT}
        decelerationRate="fast"
        onMomentumScrollEnd={settle}
        onScrollEndDrag={settle}
        contentContainerStyle={{ paddingVertical: pad }}
        nestedScrollEnabled
      >
        {items.map((label, i) => {
          const distance = Math.abs(i - index)
          return (
            <Pressable
              key={`${label}-${i}`}
              onPress={() => {
                if (i === current.current) return
                current.current = i
                tap()
                onChange(i)
                ref.current?.scrollTo({ y: i * WHEEL_ITEM_HEIGHT, animated: true })
              }}
              style={styles.row}
            >
              <Text style={[styles.text, distance === 0 ? styles.selected : { opacity: distance === 1 ? 0.55 : 0.3 }]}>{label}</Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wheel: { height: WHEEL_ITEM_HEIGHT * VISIBLE_ROWS, justifyContent: 'center' },
  band: { position: 'absolute', left: 0, right: 0, top: WHEEL_ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2), height: WHEEL_ITEM_HEIGHT, borderRadius: 14, backgroundColor: colors.cardHigh },
  row: { height: WHEEL_ITEM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.text, fontSize: 20, fontVariant: ['tabular-nums'] },
  selected: { fontWeight: '700' },
})
