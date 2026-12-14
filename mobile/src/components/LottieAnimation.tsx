import LottieView from 'lottie-react-native'
import type { AnimationObject } from 'lottie-react-native'
import { View } from 'react-native'
import { useReducedMotion } from '../hooks/useReducedMotion'

// Animações gratuitas do LottieFiles (licença "Lottie Simple"). Ficam em src/assets/lottie.
export const ANIMATIONS = {
  successCheck: require('../assets/lottie/success-check.json') as AnimationObject,
  walletAddMoney: require('../assets/lottie/wallet-add-money.json') as AnimationObject,
}

interface Props {
  name: keyof typeof ANIMATIONS
  size?: number
  loop?: boolean
  /** Chamado quando uma animação sem repetição termina. */
  onFinish?: () => void
}

/** Com "reduzir movimento" ligado, a animação não toca (e o `onFinish` dispara na hora). */
export function LottieAnimation({ name, size = 120, loop = false, onFinish }: Props) {
  const reduced = useReducedMotion()
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <LottieView
        source={ANIMATIONS[name]}
        autoPlay={!reduced}
        loop={loop && !reduced}
        style={{ width: size, height: size }}
        webStyle={{ width: size, height: size }}
        onAnimationFinish={(cancelled: boolean) => { if (!cancelled) onFinish?.() }}
      />
    </View>
  )
}
