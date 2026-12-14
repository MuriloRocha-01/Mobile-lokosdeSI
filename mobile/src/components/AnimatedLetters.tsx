import { useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native'
import type { StyleProp, TextStyle, ViewStyle } from 'react-native'
import { useReducedMotion } from '../hooks/useReducedMotion'

// Efeito "Moving Letters 6" (tobiasahlin.com/moving-letters): cada letra sobe de baixo para o lugar, uma depois da
// outra, dentro de uma máscara. Aqui roda uma vez e repete quando o texto muda. Feito só com Animated, sem biblioteca.
const LETTER_MS = 750
const STAGGER_MS = 50
const SAMPLES = 8
const ease = Easing.out(Easing.back(1.3))
const useNativeDriver = Platform.OS !== 'web'

type Layout = Pick<TextStyle, 'margin' | 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight' | 'marginHorizontal' | 'marginVertical' | 'alignSelf' | 'flex' | 'flexGrow' | 'flexShrink' | 'width'>

interface Props {
  text: string
  /** Estilo de texto (cor, tamanho, peso). Margens e alinhamento vão para o contêiner. */
  style?: StyleProp<TextStyle>
  containerStyle?: StyleProp<ViewStyle>
  align?: 'left' | 'center'
  /** Atraso antes de começar, em ms. */
  delay?: number
  accessibilityRole?: 'header' | 'text'
}

/** Curva da letra: parada embaixo até a sua vez, sobe com o easing e fica no lugar até o fim. */
function letterRange(start: number, end: number, from: number) {
  const inputRange: number[] = []
  const outputRange: number[] = []
  if (start > 0) { inputRange.push(0); outputRange.push(from) }
  for (let k = 0; k <= SAMPLES; k++) {
    inputRange.push(start + (end - start) * (k / SAMPLES))
    outputRange.push(from * (1 - ease(k / SAMPLES)))
  }
  if (end < 1) { inputRange.push(1); outputRange.push(0) }
  return { inputRange, outputRange }
}

export function AnimatedLetters({ text, style, containerStyle, align = 'left', delay = 0, accessibilityRole = 'header' }: Props) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(0)).current
  const flat: TextStyle = StyleSheet.flatten(style) ?? {}
  const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf, flex, flexGrow, flexShrink, width, ...textStyle } = flat
  const layout: Layout = { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf, flex, flexGrow, flexShrink, width }
  const size = typeof textStyle.fontSize === 'number' ? textStyle.fontSize : 16
  const words = useMemo(() => text.split(/\s+/).filter(Boolean).map(word => Array.from(word)), [text])
  const count = words.reduce((sum, word) => sum + word.length, 0)
  const total = LETTER_MS + STAGGER_MS * Math.max(0, count - 1)

  useEffect(() => {
    if (reduced) { progress.setValue(1); return }
    progress.setValue(0)
    const run = Animated.timing(progress, { toValue: 1, duration: total, delay, easing: Easing.linear, useNativeDriver })
    run.start()
    return () => run.stop()
  }, [text, reduced, total, delay, progress])

  if (reduced) return <Text accessibilityRole={accessibilityRole} style={[flat, containerStyle as StyleProp<TextStyle>]}>{text}</Text>

  let index = 0
  return (
    <View
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={text}
      style={[styles.row, { columnGap: size * 0.28, justifyContent: align === 'center' ? 'center' : 'flex-start' }, layout, containerStyle]}
    >
      {words.map((letters, wordIndex) => (
        // A máscara de cada palavra esconde a letra enquanto ela ainda está embaixo.
        <View
          key={wordIndex + letters.join('')}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ flexDirection: 'row', overflow: 'hidden', paddingTop: size * 0.2, paddingBottom: size * 0.1 }}
        >
          {letters.map((letter, letterIndex) => {
            const start = (STAGGER_MS * index++) / total
            const { inputRange, outputRange } = letterRange(start, Math.min(1, start + LETTER_MS / total), size * 1.3)
            return (
              <Animated.Text
                key={letterIndex}
                style={[textStyle, { lineHeight: size * 1.15, transform: [{ translateY: progress.interpolate({ inputRange, outputRange }) }] }]}
              >
                {letter}
              </Animated.Text>
            )
          })}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
})
