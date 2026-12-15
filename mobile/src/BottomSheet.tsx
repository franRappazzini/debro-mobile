import { type ReactNode, useCallback, useEffect } from 'react'
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { bg, navy } from './components'

type Props = {
  label: string
  close: () => void
  children: ReactNode
}

/**
 * Modal bottom sheet for reviewable actions. Gesture Handler owns the drag
 * handle so the inner ScrollView and text inputs keep their native gestures.
 */
export default function BottomSheet({ label, close, children }: Props) {
  const window = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReducedMotion()
  const sheetHeight = Math.min(720, Math.max(380, window.height - insets.top - insets.bottom - 24))
  const translateY = useSharedValue(sheetHeight)

  useEffect(() => {
    if (reduceMotion) translateY.set(0)
    else translateY.set(withSpring(0, { damping: 26, stiffness: 240, mass: 0.85 }))
  }, [reduceMotion, translateY])

  const dismiss = useCallback(() => {
    translateY.set(
      withTiming(sheetHeight, { duration: 170 }, (finished) => {
        if (finished) runOnJS(close)()
      }),
    )
  }, [close, sheetHeight, translateY])

  const pan = usePanGesture({
    activeOffsetY: 6,
    failOffsetX: [-24, 24],
    onUpdate: (event) => {
      'worklet'
      translateY.set(Math.max(0, event.translationY))
    },
    onDeactivate: (event) => {
      'worklet'
      const threshold = Math.min(150, sheetHeight * 0.22)
      if (event.translationY > threshold || event.velocityY > 900) {
        translateY.set(
          withTiming(sheetHeight, { duration: 170 }, (finished) => {
            if (finished) runOnJS(close)()
          }),
        )
      } else {
        translateY.set(withSpring(0, { damping: 26, stiffness: 240, mass: 0.85 }))
      }
    },
  })

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }))
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, 1 - translateY.value / sheetHeight)),
  }))

  return (
    <View style={styles.container} accessibilityViewIsModal onAccessibilityEscape={dismiss}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={`Close ${label}`}
        onPress={dismiss}
      />
      <Animated.View style={[styles.sheet, { height: sheetHeight }, sheetStyle]}>
        <View style={styles.handleArea}>
          <GestureDetector gesture={pan}>
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Close ${label}`}
              accessibilityHint="Drag down or activate to close"
              onAccessibilityTap={dismiss}
              style={styles.handleHit}
            >
              <View style={styles.handle} />
            </View>
          </GestureDetector>
        </View>
        <View style={styles.content}>{children}</View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    justifyContent: 'flex-end',
  },
  backdrop: {
    backgroundColor: 'rgba(20, 27, 61, 0.44)',
  },
  sheet: {
    backgroundColor: bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    elevation: 24,
    shadowColor: navy,
    shadowOpacity: Platform.OS === 'ios' ? 0.22 : 0,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
  },
  handleArea: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  handleHit: {
    width: 132,
    minHeight: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#B7B9C2',
  },
  content: {
    flex: 1,
  },
})
