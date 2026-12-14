import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import { tap } from '../utils/haptics'
import type { IconName } from '../utils/categoryIcons'

export interface SwipeAction { label: string; icon: IconName; color: string; onTrigger: () => void }

interface Props {
  children: ReactNode
  /** Revelada ao arrastar para a direita. */
  right?: SwipeAction
  /** Revelada ao arrastar para a esquerda. */
  left?: SwipeAction
  style?: StyleProp<ViewStyle>
  /** Raio da borda, para o fundo colorido acompanhar o cartão. */
  radius?: number
}

const THRESHOLD = 88
const MAX = 132

/** Linha que desliza: passou do limite ao soltar, dispara a ação; a linha sempre volta ao lugar (quem age confirma depois). */
export function SwipeableRow({ children, right, left, style, radius = 0 }: Props) {
  const x = useRef(new Animated.Value(0)).current
  const armed = useRef(false)
  const actions = useRef({ right, left })
  actions.current = { right, left }

  const pan = useMemo(() => PanResponder.create({
    // Só assume o gesto quando o movimento é claramente horizontal: a rolagem vertical e o toque seguem normais.
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      const allowed = (g.dx > 0 && actions.current.right) || (g.dx < 0 && actions.current.left)
      const dx = allowed ? Math.max(-MAX, Math.min(MAX, g.dx)) : g.dx / 6
      x.setValue(dx)
      const past = Math.abs(dx) >= THRESHOLD && !!allowed
      if (past !== armed.current) { armed.current = past; if (past) tap() }
    },
    onPanResponderRelease: (_, g) => {
      const action = g.dx >= THRESHOLD ? actions.current.right : g.dx <= -THRESHOLD ? actions.current.left : undefined
      armed.current = false
      Animated.spring(x, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start()
      action?.onTrigger()
    },
    onPanResponderTerminate: () => { armed.current = false; Animated.spring(x, { toValue: 0, useNativeDriver: false }).start() },
  }), [x])

  const panel = (action: SwipeAction | undefined, side: 'left' | 'right') => action ? (
    <Animated.View
      pointerEvents="none"
      style={[styles.panel, { backgroundColor: action.color, [side]: 0, alignItems: side === 'left' ? 'flex-start' : 'flex-end' }, {
        opacity: x.interpolate({ inputRange: side === 'left' ? [0, 24, THRESHOLD] : [-THRESHOLD, -24, 0], outputRange: side === 'left' ? [0, 0.7, 1] : [1, 0.7, 0], extrapolate: 'clamp' }),
      }]}
    >
      <Animated.View style={[styles.panelContent, { transform: [{ scale: x.interpolate({ inputRange: side === 'left' ? [0, THRESHOLD] : [-THRESHOLD, 0], outputRange: side === 'left' ? [0.8, 1.1] : [1.1, 0.8], extrapolate: 'clamp' }) }] }]}>
        <MaterialCommunityIcons name={action.icon} size={24} color="#FFFFFF" />
        <Text style={styles.panelText}>{action.label}</Text>
      </Animated.View>
    </Animated.View>
  ) : null

  return (
    <View style={[{ overflow: 'hidden', borderRadius: radius }, style]}>
      {panel(right, 'left')}
      {panel(left, 'right')}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', top: 0, bottom: 0, width: '100%', justifyContent: 'center', paddingHorizontal: 22 },
  panelContent: { alignItems: 'center', gap: 2 },
  panelText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
})
