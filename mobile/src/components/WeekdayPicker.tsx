import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme';
import { useI18n } from '../i18n';
import { SpringButton } from './Motion';

const ROW_TOP: { day: number; en: string; sr: string }[] = [
  { day: 1, en: 'Mon', sr: 'Pon' },
  { day: 2, en: 'Tue', sr: 'Uto' },
  { day: 3, en: 'Wed', sr: 'Sre' },
  { day: 4, en: 'Thu', sr: 'Čet' },
];

const ROW_BOTTOM: { day: number; en: string; sr: string }[] = [
  { day: 5, en: 'Fri', sr: 'Pet' },
  { day: 6, en: 'Sat', sr: 'Sub' },
  { day: 0, en: 'Sun', sr: 'Ned' },
];

interface Props {
  selectedDays: number[];
  onToggle: (day: number) => void;
}

export function WeekdayPicker({ selectedDays, onToggle }: Props) {
  const { lang } = useI18n();

  const renderRow = (items: typeof ROW_TOP) => (
    <View style={styles.row}>
      {items.map((w) => {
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

  return (
    <View style={styles.wrap}>
      {renderRow(ROW_TOP)}
      {renderRow(ROW_BOTTOM)}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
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
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  labelActive: {
    color: '#041A13',
    fontWeight: '900',
  },
});
