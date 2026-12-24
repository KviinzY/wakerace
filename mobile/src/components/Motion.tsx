import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { COLORS } from '../theme';

const USE_NATIVE = Platform.OS !== 'web';

interface SpringButtonProps {
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityLabel?: string;
}

/**
 * Tactile spring-animated button for every interactive element in WakeRace.
 */
export function SpringButton({
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  style,
  children,
  accessibilityLabel,
}: SpringButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const animateIn = () => {
    if (disabled) return;
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 0.94,
        speed: 35,
        bounciness: 6,
        useNativeDriver: USE_NATIVE,
      }),
      Animated.timing(opacity, {
        toValue: 0.85,
        duration: 90,
        useNativeDriver: USE_NATIVE,
      }),
    ]).start();
    onPressIn?.();
  };

  const animateOut = () => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        speed: 24,
        bounciness: 10,
        useNativeDriver: USE_NATIVE,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: USE_NATIVE,
      }),
    ]).start();
    onPressOut?.();
  };

  const flat = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const {
    flex,
    flexGrow,
    flexShrink,
    flexBasis,
    width,
    minWidth,
    maxWidth,
    alignSelf,
    margin,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginHorizontal,
    marginVertical,
    ...innerStyle
  } = flat;

  const pressableStyle: ViewStyle = {
    ...(flex !== undefined ? { flex } : {}),
    ...(flexGrow !== undefined ? { flexGrow } : {}),
    ...(flexShrink !== undefined ? { flexShrink } : {}),
    ...(flexBasis !== undefined ? { flexBasis } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(minWidth !== undefined ? { minWidth } : {}),
    ...(maxWidth !== undefined ? { maxWidth } : {}),
    ...(alignSelf !== undefined ? { alignSelf } : {}),
    ...(margin !== undefined ? { margin } : {}),
    ...(marginTop !== undefined ? { marginTop } : {}),
    ...(marginBottom !== undefined ? { marginBottom } : {}),
    ...(marginLeft !== undefined ? { marginLeft } : {}),
    ...(marginRight !== undefined ? { marginRight } : {}),
    ...(marginHorizontal !== undefined ? { marginHorizontal } : {}),
    ...(marginVertical !== undefined ? { marginVertical } : {}),
    ...(disabled ? { opacity: 0.5 } : {}),
  };

  const fillsWidth = flex !== undefined || flexGrow !== undefined || width !== undefined;

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={animateIn}
      onPressOut={animateOut}
      accessibilityLabel={accessibilityLabel}
      style={pressableStyle}
    >
      <Animated.View
        style={[
          innerStyle,
          fillsWidth ? { width: '100%' } : null,
          flex !== undefined || alignSelf === 'stretch' ? { flexGrow: 1 } : null,
          { transform: [{ scale }], opacity },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Smooth entrance slide + fade choreography for screens, cards, and modals.
 */
export function FadeSlideView({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(14);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        speed: 18,
        bounciness: 6,
        delay,
        useNativeDriver: USE_NATIVE,
      }),
    ]).start();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Spring pop animation whenever a counter value (such as lobby size) changes.
 */
export function AnimatedNumberPop({
  value,
  style,
}: {
  value: number | string;
  style?: any;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    scale.setValue(1.26);
    Animated.spring(scale, {
      toValue: 1,
      speed: 22,
      bounciness: 12,
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [value, scale]);

  return <Animated.Text style={[style, { transform: [{ scale }] }]}>{value}</Animated.Text>;
}

/**
 * Smoothly animated progress bar for XP, Daily Quests, Badges, and Live AI Workout reps.
 */
export function AnimatedProgressBar({
  pct,
  color = COLORS.mint,
  trackColor = COLORS.surface,
  height = 6,
  style,
}: {
  pct: number;
  color?: string;
  trackColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const anim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clamped, anim]);

  const widthInterpolated = anim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      style={[
        {
          height,
          borderRadius: 99,
          backgroundColor: trackColor,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        style={{
          height: '100%',
          width: widthInterpolated,
          backgroundColor: color,
          borderRadius: 99,
        }}
      />
    </View>
  );
}

/**
 * Clean cross-platform spring-animated toggle switch (pure white thumb, brand track —
 * eliminates react-native-web's teal default thumb on orange/red switches).
 */
export function AppSwitch({
  value,
  onValueChange,
  activeColor = COLORS.mint,
  disabled = false,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  activeColor?: string;
  disabled?: boolean;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: value ? 1 : 0,
      speed: 26,
      bounciness: 6,
      useNativeDriver: false,
    }).start();
  }, [value, anim]);

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  });

  const bgColor = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['#D7D0C4', activeColor],
  });

  return (
    <Pressable
      role="switch"
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View
        style={{
          width: 46,
          height: 26,
          borderRadius: 999,
          backgroundColor: bgColor,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            width: 22,
            height: 22,
            borderRadius: 999,
            backgroundColor: '#FFFFFF',
            transform: [{ translateX }],
            shadowColor: '#17191E',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.18,
            shadowRadius: 3,
            elevation: 2,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}

/**
 * Smooth animated segmented / nav bar where the glowing pill glides horizontally
 * across tabs via Animated.spring on tab change.
 */
export interface SlidingTabItem<T extends string> {
  key: T;
  label: string;
  badge?: boolean;
  renderIcon?: (active: boolean) => React.ReactNode;
}

export function SlidingTabBar<T extends string>({
  items,
  activeKey,
  onSelect,
  variant = 'dock',
}: {
  items: SlidingTabItem<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  variant?: 'dock' | 'segment';
}) {
  const { width: windowWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const containerRef = useRef<any>(null);
  const activeIdx = Math.max(
    0,
    items.findIndex((i) => i.key === activeKey)
  );
  const slideX = useRef(new Animated.Value(0)).current;
  const hasSnappedRef = useRef(false);
  const tabW = measuredWidth > 0 && items.length > 0 ? measuredWidth / items.length : 0;

  // Re-measure on viewport resize (important on web/tablet rotation) so pill never drifts!
  useEffect(() => {
    const id = setTimeout(() => {
      containerRef.current?.measure?.((_x: number, _y: number, w: number) => {
        if (typeof w === 'number' && w > 0) {
          setMeasuredWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
        }
      });
    }, 30);
    return () => clearTimeout(id);
  }, [windowWidth, items.length]);

  useEffect(() => {
    if (tabW <= 0) return;
    const targetX = activeIdx * tabW;
    if (!hasSnappedRef.current) {
      hasSnappedRef.current = true;
      slideX.setValue(targetX);
      return;
    }
    Animated.spring(slideX, {
      toValue: targetX,
      speed: 24,
      bounciness: 6,
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [activeIdx, tabW, slideX]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      setMeasuredWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
    }
  };

  return (
    <View
      style={[
        styles.tabContainer,
        variant === 'dock' ? styles.dockContainer : styles.segmentContainer,
      ]}
    >
      <View
        ref={containerRef}
        onLayout={onLayout}
        style={styles.innerTrack}
      >
        {tabW > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              variant === 'dock' ? styles.dockPill : styles.segmentPill,
              {
                width: tabW,
                transform: [{ translateX: slideX }],
              },
            ]}
          />
        )}
        {items.map((item) => {
          const active = item.key === activeKey;
          return (
            <Pressable
              key={item.key}
              style={styles.tabBtn}
              onPress={() => onSelect(item.key)}
            >
              <View style={{ alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                {item.renderIcon && (
                  <View style={{ position: 'relative' }}>
                    {item.renderIcon(active)}
                    {item.badge && <View style={styles.badgeDot} />}
                  </View>
                )}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                  style={[
                    styles.tabLabel,
                    variant === 'segment' && { fontSize: 11, paddingHorizontal: 3 },
                    active && { color: COLORS.primary },
                  ]}
                >
                  {item.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabContainer: {
    flexDirection: 'row',
    position: 'relative',
    alignItems: 'center',
  },
  dockContainer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    borderRadius: 24,
    padding: 6,
    shadowColor: '#2B2116',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 18,
    elevation: 6,
  },
  segmentContainer: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 4,
  },
  innerTrack: {
    flex: 1,
    flexDirection: 'row',
    position: 'relative',
    alignItems: 'center',
  },
  slidingPill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 16,
  },
  dockPill: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(240, 90, 55, 0.28)',
    borderRadius: 18,
  },
  segmentPill: {
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 11,
    shadowColor: '#2B2116',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  tabBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
  badgeDot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 8,
    height: 8,
    borderRadius: 99,
    backgroundColor: COLORS.crimson,
  },
});
