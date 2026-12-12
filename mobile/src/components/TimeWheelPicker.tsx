import React, { useEffect, useRef } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme';
import { SpringButton } from './Motion';

const ITEM_HEIGHT = 48;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const QUICK_TIMES: [number, number][] = [
  [6, 0],
  [6, 30],
  [7, 0],
  [7, 30],
  [8, 0],
];

interface Props {
  hour: number;
  minute: number;
  onChange: (hour: number, minute: number) => void;
}

export function TimeWheelPicker({ hour, minute, onChange }: Props) {
  const hourRef = useRef<any>(null);
  const minRef = useRef<any>(null);
  const draggingRef = useRef<'hour' | 'min' | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      if (draggingRef.current !== 'hour') {
        hourRef.current?.scrollTo({ y: hour * ITEM_HEIGHT, animated: false });
      }
      if (draggingRef.current !== 'min') {
        minRef.current?.scrollTo({ y: minute * ITEM_HEIGHT, animated: false });
      }
    }, 40);
    return () => clearTimeout(id);
  }, [hour, minute]);

  const commitHourScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = null;
    const idx = Math.max(0, Math.min(23, Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
    if (idx !== hour) onChange(idx, minute);
  };

  const commitMinScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = null;
    const idx = Math.max(0, Math.min(59, Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
    if (idx !== minute) onChange(hour, idx);
  };

  const jumpTo = (h: number, m: number) => {
    hourRef.current?.scrollTo({ y: h * ITEM_HEIGHT, animated: true });
    minRef.current?.scrollTo({ y: m * ITEM_HEIGHT, animated: true });
    onChange(h, m);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.wheelBox}>
        {/* Centered active row highlight band */}
        <View pointerEvents="none" style={styles.centerBand} />

        {/* Hours Drum */}
        <ScrollView
          ref={hourRef}
          style={styles.drum}
          contentContainerStyle={{ paddingVertical: ITEM_HEIGHT }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          onScrollBeginDrag={() => {
            draggingRef.current = 'hour';
          }}
          onMomentumScrollEnd={commitHourScroll}
          onScrollEndDrag={commitHourScroll}
        >
          {HOURS.map((h) => {
            const active = h === hour;
            return (
              <Pressable
                key={h}
                style={styles.itemRow}
                onPress={() => jumpTo(h, minute)}
              >
                <Text style={[styles.itemText, active && styles.itemTextActive]}>
                  {String(h).padStart(2, '0')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={styles.colon}>:</Text>

        {/* Minutes Drum */}
        <ScrollView
          ref={minRef}
          style={styles.drum}
          contentContainerStyle={{ paddingVertical: ITEM_HEIGHT }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          onScrollBeginDrag={() => {
            draggingRef.current = 'min';
          }}
          onMomentumScrollEnd={commitMinScroll}
          onScrollEndDrag={commitMinScroll}
        >
          {MINUTES.map((m) => {
            const active = m === minute;
            return (
              <Pressable
                key={m}
                style={styles.itemRow}
                onPress={() => jumpTo(hour, m)}
              >
                <Text style={[styles.itemText, active && styles.itemTextActive]}>
                  {String(m).padStart(2, '0')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Clean 1-Tap Preset Bar */}
      <View style={styles.presetsRow}>
        {QUICK_TIMES.map(([ph, pm]) => {
          const isMatch = hour === ph && minute === pm;
          return (
            <SpringButton
              key={`${ph}:${pm}`}
              style={[styles.presetPill, isMatch && styles.presetPillActive]}
              onPress={() => jumpTo(ph, pm)}
            >
              <Text style={[styles.presetText, isMatch && styles.presetTextActive]}>
                {String(ph).padStart(2, '0')}:{String(pm).padStart(2, '0')}
              </Text>
            </SpringButton>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  wheelBox: {
    height: ITEM_HEIGHT * 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(7, 9, 17, 0.72)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    position: 'relative',
    paddingHorizontal: 18,
  },
  centerBand: {
    position: 'absolute',
    left: 10,
    right: 10,
    top: ITEM_HEIGHT,
    height: ITEM_HEIGHT,
    borderRadius: 14,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(46, 229, 181, 0.36)',
  },
  drum: { flex: 1, height: ITEM_HEIGHT * 3 },
  itemRow: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    color: COLORS.textDim,
    fontSize: 22,
    fontWeight: '700',
  },
  itemTextActive: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: '900',
  },
  colon: {
    color: COLORS.mint,
    fontSize: 30,
    fontWeight: '900',
    paddingHorizontal: 6,
    marginBottom: 2,
  },
  presetsRow: { flexDirection: 'row', gap: 6 },
  presetPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  presetPillActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  presetText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800' },
  presetTextActive: { color: COLORS.text, fontWeight: '900' },
});
