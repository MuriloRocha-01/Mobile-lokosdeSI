import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Animated, Easing, Platform } from 'react-native'
import { useReducedMotion } from '../hooks/useReducedMotion'

const useNativeDriver = Platform.OS !== 'web'

/** Entrada suave da tela: aparece subindo uns pixels. Ao trocar de tela (nova chave), a animação toca de novo. */
export function ScreenTransition({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current
  useEffect(() => {
    if (reduced) { progress.setValue(1); return }
    const run = Animated.timing(progress, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver })
    run.start()
    return () => run.stop()
  }, [reduced, progress])
  return (
    <Animated.View style={{ flex: 1, opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
      {children}
    </Animated.View>
  )
}
