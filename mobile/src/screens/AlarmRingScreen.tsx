import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { AlarmClock, BellOff } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { startAlarmLoop, stopAlarmLoop } from '../lib/alarmAudio';
import { startAlarmRinging, stopAlarmRinging, triggerHaptic } from '../lib/nativeBlocker';
import { SharedAlarm } from '../lib/types';
import { FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  alarm: SharedAlarm;
  isFallbackOrphan?: boolean;
  onDismiss: () => void;
  onSilenceOnly?: () => void;
}

export function AlarmRingScreen({ alarm, isFallbackOrphan, onDismiss, onSilenceOnly }: Props) {
  const { t } = useI18n();
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (Platform.OS === 'android') {
      void startAlarmRinging(alarm.id, alarm.title, alarm.system_ringtone_uri);
    } else {
      startAlarmLoop(alarm.sound, alarm.fade_in_secs);
    }
    triggerHaptic('heavy');

    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.12,
          duration: 550,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 550,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    anim.start();

    return () => {
      anim.stop();
      stopAlarmLoop();
      if (Platform.OS === 'android') {
        void stopAlarmRinging();
      }
    };
  }, [alarm]);

  const handleDismiss = async () => {
    stopAlarmLoop();
    await stopAlarmRinging();
    triggerHaptic('success');
    onDismiss();
  };

  const handleSilenceOnly = async () => {
    stopAlarmLoop();
    await stopAlarmRinging();
    triggerHaptic('light');
    onSilenceOnly?.();
  };

  return (
    <FadeSlideView style={styles.screen}>
      <Text style={styles.kicker}>{t.race.ringingTitle}</Text>
      <Text style={styles.clock}>
        {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
      </Text>
      <Text style={styles.title}>{alarm.title}</Text>

      <Animated.View style={[styles.pulseCircle, { transform: [{ scale: pulse }] }]}>
        <AlarmClock size={62} color="#FFFFFF" />
      </Animated.View>

      <Text style={styles.sub}>
        {isFallbackOrphan ? t.race.fallbackAlarmNotice : t.race.ringingSub}
      </Text>

      <SpringButton style={[UI.mintBtn, styles.dismissBtn]} onPress={handleDismiss}>
        <BellOff size={20} color="#041A13" />
        <Text style={[UI.mintBtnText, { fontSize: 15 }]}>{t.race.dismissBtn}</Text>
      </SpringButton>

      {isFallbackOrphan && onSilenceOnly && (
        <SpringButton
          style={[UI.dangerBtn, { width: '100%', paddingVertical: 14 }]}
          onPress={handleSilenceOnly}
        >
          <Text style={{ color: COLORS.crimson, fontWeight: '800', fontSize: 14 }}>
            {t.race.silenceOnlyBtn}
          </Text>
        </SpringButton>
      )}
    </FadeSlideView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  kicker: {
    color: COLORS.amber,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 2,
  },
  clock: {
    color: COLORS.text,
    fontSize: 68,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -2,
  },
  title: { color: COLORS.textMuted, fontSize: 17, fontWeight: '700' },
  pulseCircle: {
    width: 146,
    height: 146,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
    borderWidth: 6,
    borderColor: 'rgba(124, 92, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 20,
  },
  sub: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', maxWidth: 300 },
  dismissBtn: { width: '100%', paddingVertical: 18, marginTop: 12 },
});
