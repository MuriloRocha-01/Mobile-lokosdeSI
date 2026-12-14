import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Text } from 'react-native'
import type { TextProps } from 'react-native'
import { brl } from '../utils/format'
import { useReducedMotion } from '../hooks/useReducedMotion'

interface Props extends Omit<TextProps, 'children'> {
  /** Valor em reais; `null`/`undefined` mostra "—" (ainda carregando). */
  value: number | null | undefined
  duration?: number
  /** Formata o valor mostrado; padrão: R$ 1.234,50. */
  format?: (value: number) => string
}

/** Valor em reais que "conta" até o número novo: na primeira vez sobe de zero, depois parte do que já estava na tela. */
export function AnimatedNumber({ value, duration = 700, format = brl, ...textProps }: Props) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(0)).current
  const shown = useRef(0)
  const [display, setDisplay] = useState<number | null>(null)

  useEffect(() => {
    if (value == null) { setDisplay(null); return }
    if (reduced || !Number.isFinite(value)) { shown.current = value; setDisplay(value); return }
    const from = shown.current
    if (from === value) { setDisplay(value); return }
    progress.setValue(0)
    const id = progress.addListener(({ value: t }) => {
      const next = from + (value - from) * t
      shown.current = next
      setDisplay(next)
    })
    const run = Animated.timing(progress, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false })
    run.start(({ finished }) => { if (finished) { shown.current = value; setDisplay(value) } })
    return () => { run.stop(); progress.removeListener(id) }
  }, [value, reduced, duration, progress])

  // Leitores de tela ouvem sempre o valor final, não os números intermediários.
  return <Text {...textProps} accessibilityLabel={value == null ? undefined : format(value)}>{display == null ? '—' : format(display)}</Text>
}
