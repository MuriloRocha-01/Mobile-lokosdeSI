import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** Verdadeiro quando a pessoa pediu "reduzir movimento" no sistema: as animações decorativas ficam paradas. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    let alive = true
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduced(value) }).catch(() => {})
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => { alive = false; subscription.remove() }
  }, [])
  return reduced
}
