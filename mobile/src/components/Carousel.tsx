import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useTheme } from '../hooks/useTheme'

// Carrossel de deslizar, no estilo do Swiper (swiperjs.com): um slide por vez, encaixa no lugar, indicadores
// que "esticam" no slide atual e rodízio automático que pausa quando a pessoa encosta. A biblioteca Swiper é só web;
// este é feito com ScrollView e funciona no app e na web.
interface Props<T> {
  data: T[]
  keyExtractor: (item: T, index: number) => string
  renderItem: (item: T, index: number) => ReactNode
  /** Troca de slide sozinha a cada tantos ms (0 = desligado). Fica parado com "reduzir movimento". */
  autoplayMs?: number
  gap?: number
  /** Quanto do próximo slide aparece na borda, em px (0 = um slide por vez, na largura toda). */
  peek?: number
  /** Slide mostrado ao abrir. */
  initialPage?: number
  /** Chamado quando o slide da frente muda (deslizando ou pelo rodízio automático). */
  onPageChange?: (index: number) => void
}

export function Carousel<T>({ data, keyExtractor, renderItem, autoplayMs = 0, gap = 12, peek = 0, initialPage = 0, onPageChange }: Props<T>) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const scroller = useRef<ScrollView>(null)
  const x = useRef(new Animated.Value(0)).current
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(initialPage)
  const changed = useRef(onPageChange)
  changed.current = onPageChange
  const reported = useRef(initialPage)
  useEffect(() => { if (page !== reported.current) { reported.current = page; changed.current?.(page) } }, [page])
  const dragging = useRef(false)
  const slide = Math.max(0, width - peek)
  const step = slide + gap
  useEffect(() => { if (step && initialPage > 0) scroller.current?.scrollTo({ x: initialPage * step, animated: false }) }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  // Na web o deslize animado não dispara "momentum end"; seguir o deslocamento garante a página certa.
  useEffect(() => {
    if (!step) return
    const id = x.addListener(({ value }) => setPage(Math.max(0, Math.min(data.length - 1, Math.round(value / step)))))
    return () => x.removeListener(id)
  }, [x, step, data.length])

  const goTo = useCallback((next: number) => { scroller.current?.scrollTo({ x: next * step, animated: true }) }, [step])

  useEffect(() => {
    if (!autoplayMs || reduced || data.length < 2 || !width) return
    const timer = setInterval(() => { if (!dragging.current) goTo((page + 1) % data.length) }, autoplayMs)
    return () => clearInterval(timer)
  }, [autoplayMs, reduced, data.length, width, page, goTo])

  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false
    if (step) setPage(Math.max(0, Math.min(data.length - 1, Math.round(event.nativeEvent.contentOffset.x / step))))
  }

  return (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel={`Carrossel, item ${page + 1} de ${data.length}`}>
      {width > 0 && (
        <Animated.ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={step}
          snapToAlignment="start"
          disableIntervalMomentum
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
          onScrollBeginDrag={() => { dragging.current = true }}
          onScrollEndDrag={() => { dragging.current = false }}
          onMomentumScrollEnd={settle}
          contentContainerStyle={{ gap }}
        >
          {data.map((item, index) => <View key={keyExtractor(item, index)} style={{ width: slide }}>{renderItem(item, index)}</View>)}
        </Animated.ScrollView>
      )}
      {data.length > 1 && (
        <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {data.map((_, index) => {
            const range = [(index - 1) * step, index * step, (index + 1) * step]
            return (
              <Animated.View
                key={index}
                style={[styles.dot, {
                  backgroundColor: colors.primary,
                  width: step ? x.interpolate({ inputRange: range, outputRange: [6, 22, 6], extrapolate: 'clamp' }) : index === 0 ? 22 : 6,
                  opacity: step ? x.interpolate({ inputRange: range, outputRange: [0.28, 1, 0.28], extrapolate: 'clamp' }) : index === 0 ? 1 : 0.28,
                }]}
              />
            )
          })}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 10, height: 8 },
  dot: { height: 6, borderRadius: 3 },
})
