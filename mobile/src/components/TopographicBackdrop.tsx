import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * Clean sunlit morning canvas with gentle warm sunrise apricot wash
 * and whisper-subtle topographic paper elevation lines — zero gloom, zero harsh neon.
 */
export function TopographicBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={['#FAF7F2', '#F6F2EA', '#F2ECE2']}
        locations={[0, 0.52, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 440 900"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id="morningSunGlow" cx="85%" cy="6%" r="55%" fx="85%" fy="6%">
            <Stop offset="0%" stopColor="#F59B65" stopOpacity="0.20" />
            <Stop offset="55%" stopColor="#FAD2B3" stopOpacity="0.08" />
            <Stop offset="100%" stopColor="#FAF7F2" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="morningSageGlow" cx="12%" cy="92%" r="48%" fx="12%" fy="92%">
            <Stop offset="0%" stopColor="#8ED8BA" stopOpacity="0.14" />
            <Stop offset="55%" stopColor="#C8EBDC" stopOpacity="0.05" />
            <Stop offset="100%" stopColor="#F2ECE2" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="440" height="900" fill="url(#morningSunGlow)" />
        <Rect width="440" height="900" fill="url(#morningSageGlow)" />

        <Path
          d="M-40 165 C 85 95, 210 215, 340 120 C 410 70, 450 105, 490 80"
          stroke="rgba(196, 168, 136, 0.22)"
          strokeWidth="1.1"
          fill="none"
        />
        <Path
          d="M-40 215 C 95 140, 220 260, 355 160 C 425 110, 460 145, 490 125"
          stroke="rgba(240, 90, 55, 0.10)"
          strokeWidth="0.9"
          fill="none"
        />
        <Path
          d="M-50 600 C 70 530, 175 660, 310 560 C 390 500, 450 540, 490 510"
          stroke="rgba(196, 168, 136, 0.18)"
          strokeWidth="1"
          fill="none"
        />
        <Path
          d="M-50 650 C 80 580, 185 710, 325 610 C 405 550, 455 590, 495 565"
          stroke="rgba(22, 156, 107, 0.08)"
          strokeWidth="0.9"
          fill="none"
        />
      </Svg>
    </View>
  );
}
