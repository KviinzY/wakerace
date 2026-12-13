import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme';
import { useI18n } from '../i18n';
import { SpringButton } from './Motion';

const DAYS: { day: number; en: string; sr: string }[] = [
  { day: 1, en: 'M', sr: 'P' },
  { day: 2, en: 'T', sr: 'U' },
  { day: 3, en: 'W', sr: 'S' },
  { day: 4, en: 'T', sr: 'Č' },
  { day: 5, en: 'F', sr: 'P' },
  { day: 6, en: 'S', sr: 'S' },
  { day: 0, en: 'S', sr: 'N' },
];

interface Props {
  selectedDays: number[];
  onToggle: (day: number) => void;
}

export function WeekdayPicker({ selectedDays, onToggle }: Props) {
  const { lang } = useI18n();

  return (
    <View style={styles.row}>
      {DAYS.map((w) => {
        const active = selectedDays.includes(w.day);
        return (
          <SpringButton
            key={w.day}
            style={[styles.btn, active && styles.btnActive]}
            onPress={() => onToggle(w.day)}
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {lang === 'sr' ? w.sr : w.en}
            </Text>
          </SpringButton>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, width: '100%' },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.mint,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  labelActive: {
    color: '#041A13',
    fontWeight: '900',
  },
});
