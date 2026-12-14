import { useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useTheme } from '../hooks/useTheme'

// Fundo animado para o topo de uma tela, no estilo do "header" do Finisher (finisher.co/lab/header): manchas de cor
// que flutuam devagar, camadas de ondas em velocidades diferentes e pequenas partículas que sobem.
// Feito com react-native-svg + Animated: roda no app e na web.
const useNativeDriver = Platform.OS !== 'web'

interface Blob { color: 'accent' | 'income' | 'expense'; size: number; x: number; y: number; alpha: number; dx: number; dy: number; ms: number }

// x e y são frações da largura/altura do cabeçalho (posição do centro); dx e dy, o quanto a mancha passeia, em px.
const BLOBS: Blob[] = [
  { color: 'accent', size: 380, x: 0.12, y: 0.05, alpha: 0.5, dx: 70, dy: 40, ms: 11000 },
  { color: 'income', size: 320, x: 0.92, y: 0.18, alpha: 0.36, dx: -60, dy: 55, ms: 13500 },
  { color: 'expense', size: 280, x: 0.45, y: 0.62, alpha: 0.26, dx: 55, dy: -35, ms: 15000 },
  { color: 'accent', size: 220, x: 0.85, y: 0.7, alpha: 0.3, dx: -40, dy: -30, ms: 9500 },
]
const PARTICLES = [
  { x: 0.1, y: 0.8, r: 3, rise: 70, ms: 7500 }, { x: 0.22, y: 0.55, r: 2, rise: 55, ms: 9000 },
  { x: 0.38, y: 0.9, r: 2.5, rise: 80, ms: 8200 }, { x: 0.55, y: 0.7, r: 3.5, rise: 65, ms: 10500 },
  { x: 0.7, y: 0.85, r: 2, rise: 60, ms: 7000 }, { x: 0.82, y: 0.5, r: 3, rise: 75, ms: 9800 },
  { x: 0.93, y: 0.78, r: 2.5, rise: 58, ms: 8600 },
]

function loop(value: Animated.Value, ms: number, delay = 0) {
  return Animated.loop(Animated.sequence([
    Animated.timing(value, { toValue: 1, duration: ms, delay, easing: Easing.inOut(Easing.sin), useNativeDriver }),
    Animated.timing(value, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver }),
  ]))
}

function BlobView({ blob, width, height, tint, dark, still, index }: { blob: Blob; width: number; height: number; tint: string; dark: boolean; still: boolean; index: number }) {
  const t = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still) return
    const run = loop(t, blob.ms, index * 700)
    run.start()
    return () => run.stop()
  }, [still, blob.ms, index, t])
  const id = 'aurora-blob-' + index
  const alpha = blob.alpha * (dark ? 0.32 : 1)
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', left: width * blob.x - blob.size / 2, top: height * blob.y - blob.size / 2, width: blob.size, height: blob.size,
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, blob.dx] }) },
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, blob.dy] }) },
          { scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
        ],
      }}
    >
      <Svg width={blob.size} height={blob.size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={tint} stopOpacity={alpha} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={blob.size / 2} cy={blob.size / 2} r={blob.size / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  )
}

function Particle({ spec, width, height, tint, still, index }: { spec: (typeof PARTICLES)[number]; width: number; height: number; tint: string; still: boolean; index: number }) {
  const t = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still) return
    const run = Animated.loop(Animated.timing(t, { toValue: 1, duration: spec.ms, delay: index * 600, easing: Easing.linear, useNativeDriver }))
    run.start()
    return () => run.stop()
  }, [still, spec.ms, index, t])
  const d = spec.r * 2
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', left: width * spec.x, top: height * spec.y, width: d, height: d, borderRadius: spec.r, backgroundColor: tint,
        opacity: t.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.55, 0.55, 0] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -spec.rise] }) }],
      }}
    />
  )
}

// Cada onda é um desenho com DOIS períodos exatos; deslizar uma largura inteira para a esquerda e recomeçar parece infinito.
interface Wave { y: number; amp: number; periods: number; ms: number; alpha: number; reverse?: boolean }
const WAVES: Wave[] = [
  { y: 0.58, amp: 26, periods: 1, ms: 16000, alpha: 0.24 },
  { y: 0.66, amp: 34, periods: 1, ms: 22000, alpha: 0.3, reverse: true },
  { y: 0.76, amp: 22, periods: 2, ms: 12000, alpha: 0.36 },
]

function wavePath(width: number, wave: Wave, height: number) {
  const top = height * wave.y
  const parts: string[] = []
  for (let x = 0; x <= width * 2; x += 6) {
    const y = top + wave.amp * Math.sin((x / width) * Math.PI * 2 * wave.periods)
    parts.push(`${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`)
  }
  const line = parts.join(' ')
  return { line, area: `${line} L${width * 2} ${height} L0 ${height} Z` }
}

function WaveView({ wave, width, height, from, to, still, index }: { wave: Wave; width: number; height: number; from: string; to: string; still: boolean; index: number }) {
  const t = useRef(new Animated.Value(0)).current
  const { line, area } = useMemo(() => wavePath(width, wave, height), [width, wave, height])
  useEffect(() => {
    if (still) return
    t.setValue(0)
    const run = Animated.loop(Animated.timing(t, { toValue: 1, duration: wave.ms, easing: Easing.linear, useNativeDriver }))
    run.start()
    return () => run.stop()
  }, [still, wave.ms, t, width])
  const id = 'aurora-wave-' + index
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, width: width * 2, height, transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: wave.reverse ? [-width, 0] : [0, -width] }) }] }}
    >
      <Svg width={width * 2} height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={from} stopOpacity={wave.alpha} />
            <Stop offset="1" stopColor={to} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={area} fill={`url(#${id})`} />
        <Path d={line} fill="none" stroke={from} strokeOpacity={Math.min(0.55, wave.alpha * 2.2)} strokeWidth={1.5} />
      </Svg>
    </Animated.View>
  )
}

/** Fica atrás do conteúdo, colado no topo; a base some suavemente na cor de fundo da tela. */
export function AuroraHeader({ height = 360 }: { height?: number }) {
  const { colors, mode } = useTheme()
  const { width } = useWindowDimensions()
  const still = useReducedMotion()
  const dark = mode === 'dark'
  const tints = useMemo(() => ({ accent: colors.accent, income: colors.income, expense: colors.expense }), [colors.accent, colors.income, colors.expense])
  return (
    <View pointerEvents="none" style={[styles.root, { height }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {BLOBS.map((blob, index) => <BlobView key={index} blob={blob} width={width} height={height} tint={tints[blob.color]} dark={dark} still={still} index={index} />)}
      {WAVES.map((wave, index) => <WaveView key={index} wave={wave} width={width} height={height} from={index === 1 ? tints.income : tints.accent} to={tints.income} still={still} index={index} />)}
      {!still && PARTICLES.map((spec, index) => <Particle key={index} spec={spec} width={width} height={height} tint={colors.text} still={still} index={index} />)}
      <Svg width="100%" height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="aurora-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.55" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={height} fill="url(#aurora-fade)" />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
})
