import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';

/**
 * Clean animated topographic contour map + soft Midnight Dawn ambient orbs.
 * Zero random text stamps or overlapping coordinates.
 */
export function TopographicBackdrop() {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 10000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 10000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [drift]);

  const translateY = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -16],
  });
  const glowScale = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.14],
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={['#070911', '#0D1224', '#080A14']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft Indigo & Dawn Mint Ambient Orbs */}
      <Animated.View style={[styles.indigoOrb, { transform: [{ scale: glowScale }] }]} />
      <Animated.View style={[styles.mintOrb, { transform: [{ scale: glowScale }] }]} />

      {/* Topographic Contour Lines */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 440 900" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <Pattern id="subtleDots" width="26" height="26" patternUnits="userSpaceOnUse">
              <Circle cx="2" cy="2" r="0.85" fill="rgba(255,255,255,0.045)" />
            </Pattern>
          </Defs>
          <Rect width="440" height="900" fill="url(#subtleDots)" />

          <Path
            d="M-40 160 C 80 85, 210 210, 340 110 C 410 55, 450 95, 490 70"
            stroke="rgba(124, 92, 255, 0.16)"
            strokeWidth="1.2"
            fill="none"
          />
          <Path
            d="M-40 205 C 95 125, 220 250, 355 150 C 425 100, 460 135, 490 115"
            stroke="rgba(46, 229, 181, 0.10)"
            strokeWidth="1"
            fill="none"
          />
          <Path
            d="M-30 255 C 110 175, 235 295, 370 195 C 430 150, 465 180, 495 160"
            stroke="rgba(255, 255, 255, 0.05)"
            strokeWidth="1"
            fill="none"
          />

          <Path
            d="M-50 560 C 70 490, 175 630, 310 530 C 390 470, 450 510, 490 480"
            stroke="rgba(46, 229, 181, 0.13)"
            strokeWidth="1.2"
            fill="none"
          />
          <Path
            d="M-50 610 C 80 540, 185 680, 325 580 C 405 520, 455 560, 495 535"
            stroke="rgba(124, 92, 255, 0.10)"
            strokeWidth="1"
            fill="none"
          />
          <Path
            d="M-40 665 C 95 595, 200 735, 340 635 C 420 580, 465 615, 500 595"
            stroke="rgba(255, 255, 255, 0.045)"
            strokeWidth="1"
            fill="none"
          />

          <Path
            d="M 285 285 C 375 255, 425 345, 355 405 C 285 465, 215 385, 250 320 Z"
            stroke="rgba(124, 92, 255, 0.10)"
            strokeWidth="1.1"
            fill="none"
          />
          <Path
            d="M 302 305 C 362 285, 395 345, 347 387 C 299 429, 252 375, 275 330 Z"
            stroke="rgba(46, 229, 181, 0.08)"
            strokeWidth="1"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  indigoOrb: {
    position: 'absolute',
    top: -100,
    right: -70,
    width: 300,
    height: 300,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
  },
  mintOrb: {
    position: 'absolute',
    bottom: -90,
    left: -90,
    width: 280,
    height: 280,
    borderRadius: 999,
    backgroundColor: 'rgba(46, 229, 181, 0.09)',
  },
});
