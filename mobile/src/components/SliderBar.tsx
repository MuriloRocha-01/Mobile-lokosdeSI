import { useMemo, useRef, useState } from 'react'
import { PanResponder, StyleSheet, View } from 'react-native'
import { useTheme } from '../hooks/useTheme'
import { tap } from '../utils/haptics'

interface Props {
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  accessibilityLabel: string
  /** Texto lido pelo leitor de tela para o valor atual. */
  valueText?: string
}

const THUMB = 28

/** Controle deslizante simples (sem módulo nativo): arraste ou toque na barra; no leitor de tela, aumentar/diminuir. */
export function SliderBar({ value, min, max, step = 1, onChange, accessibilityLabel, valueText }: Props) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const live = useRef({ width: 0, min, max, step, onChange, value })
  live.current = { width, min, max, step, onChange, value }
  const last = useRef(value)

  const pan = useMemo(() => {
    const at = (x: number) => {
      const { width: w, min: lo, max: hi, step: st, onChange: change } = live.current
      const usable = Math.max(1, w - THUMB)
      const ratio = Math.min(1, Math.max(0, (x - THUMB / 2) / usable))
      const next = Math.round((lo + ratio * (hi - lo)) / st) * st
      if (next !== last.current) { last.current = next; tap(); change(next) }
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => at(event.nativeEvent.locationX),
      onPanResponderMove: event => at(event.nativeEvent.locationX),
    })
  }, [])

  const ratio = (value - min) / (max - min)
  const left = ratio * Math.max(0, width - THUMB)
  const center = left + THUMB / 2
  return (
    <View
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value, text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event => {
        const delta = event.nativeEvent.actionName === 'increment' ? step : event.nativeEvent.actionName === 'decrement' ? -step : 0
        onChange(Math.min(max, Math.max(min, value + delta)))
      }}
      style={styles.hit}
      {...pan.panHandlers}
    >
      <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.cardHigh }]} />
      <View pointerEvents="none" style={[styles.fill, { backgroundColor: colors.primary, left: Math.min(center, width / 2), width: Math.abs(center - width / 2) }]} />
      <View pointerEvents="none" style={[styles.mid, { backgroundColor: colors.muted }]} />
      <View pointerEvents="none" style={[styles.thumb, { left, backgroundColor: colors.primary, borderColor: colors.card }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  hit: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3 },
  fill: { position: 'absolute', height: 6, borderRadius: 3, top: 19 },
  mid: { position: 'absolute', left: '50%', width: 2, height: 14, top: 15, marginLeft: -1, opacity: 0.5 },
  thumb: { position: 'absolute', top: 8, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3 },
})
