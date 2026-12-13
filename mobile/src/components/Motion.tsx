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
          flex !== undefined ? { flexGrow: 1 } : null,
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
  const [width, setWidth] = useState(0);
  const activeIdx = Math.max(
    0,
    items.findIndex((i) => i.key === activeKey)
  );
  const slideX = useRef(new Animated.Value(0)).current;
  const padding = variant === 'dock' ? 6 : 4;
  const tabW = width > 0 ? (width - padding * 2) / items.length : 0;

  useEffect(() => {
    if (tabW <= 0) return;
    Animated.spring(slideX, {
      toValue: activeIdx * tabW,
      speed: 22,
      bounciness: 8,
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [activeIdx, tabW, slideX]);

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
  };

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.tabContainer,
        variant === 'dock' ? styles.dockContainer : styles.segmentContainer,
      ]}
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
                style={[
                  styles.tabLabel,
                  variant === 'segment' && { fontSize: 12 },
                  active && { color: '#FFFFFF' },
                ]}
              >
                {item.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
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
    backgroundColor: 'rgba(14, 18, 32, 0.92)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 22,
    padding: 6,
  },
  segmentContainer: {
    backgroundColor: 'rgba(7, 9, 17, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 4,
  },
  slidingPill: {
    position: 'absolute',
    left: 6,
    top: 6,
    bottom: 6,
    borderRadius: 16,
  },
  dockPill: {
    left: 6,
    top: 6,
    bottom: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
  },
  segmentPill: {
    left: 4,
    top: 4,
    bottom: 4,
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: 11,
  },
  tabBtn: {
    flex: 1,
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
