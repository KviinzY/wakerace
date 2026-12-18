import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BellOff, Sun } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { startAlarmLoop, stopAlarmLoop } from '../lib/alarmAudio';
import { formatMissionLabel } from '../lib/missionLabels';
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
  const breath = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (Platform.OS === 'android') {
      void startAlarmRinging(alarm.id, alarm.title, alarm.system_ringtone_uri);
    } else {
      startAlarmLoop(alarm.sound, alarm.fade_in_secs);
    }
    triggerHaptic('heavy');

    // Calm, smooth sunrise horizon breathing — never harsh flickering!
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(breath, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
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
  }, [alarm, breath]);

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

  const outerRingScale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] });
  const outerRingOpacity = breath.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.18] });

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#FFFBF6', '#FFEDE0', '#FFE0C9']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      <FadeSlideView style={styles.screen}>
        <View style={styles.kickerPill}>
          <Sun size={14} color={COLORS.primary} />
          <Text style={styles.kicker}>{t.race.ringingTitle}</Text>
        </View>

        <Text style={styles.clock}>
          {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
        </Text>
        <Text style={styles.title}>{alarm.title}</Text>

        {/* Clean warm sunrise crest — zero dark circle, zero jarring flicker */}
        <View style={styles.emblemStage}>
          <Animated.View
            style={[
              styles.warmAuraOuter,
              { transform: [{ scale: outerRingScale }], opacity: outerRingOpacity },
            ]}
          />
          <View style={styles.warmAuraInner} />
          <View style={styles.logoCard}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logoImg}
              resizeMode="cover"
            />
          </View>
        </View>

        {alarm.missions.length > 0 && (
          <View style={styles.missionPreviewRow}>
            {alarm.missions.slice(0, 3).map((m) => (
              <View key={m.id} style={styles.missionChip}>
                <Text style={styles.missionChipTxt}>{formatMissionLabel(m.config, t)}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.sub}>
          {isFallbackOrphan ? t.race.fallbackAlarmNotice : t.race.ringingSub}
        </Text>

        <SpringButton style={[UI.primaryBtn, styles.dismissBtn]} onPress={handleDismiss}>
          <BellOff size={20} color="#FFFFFF" />
          <Text style={[UI.primaryBtnText, { fontSize: 15 }]}>{t.race.dismissBtn}</Text>
        </SpringButton>

        {isFallbackOrphan && onSilenceOnly && (
          <SpringButton
            style={[UI.secondaryBtn, { width: '100%', paddingVertical: 14 }]}
            onPress={handleSilenceOnly}
          >
            <Text style={{ color: COLORS.crimson, fontWeight: '800', fontSize: 14 }}>
              {t.race.silenceOnlyBtn}
            </Text>
          </SpringButton>
        )}
      </FadeSlideView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  screen: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  kickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(240, 90, 55, 0.25)',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  kicker: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  clock: {
    color: COLORS.text,
    fontSize: 72,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -2.5,
    marginTop: 2,
  },
  title: { color: COLORS.textMuted, fontSize: 16, fontWeight: '700' },
  emblemStage: {
    width: 176,
    height: 176,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  warmAuraOuter: {
    position: 'absolute',
    width: 172,
    height: 172,
    borderRadius: 999,
    backgroundColor: 'rgba(240, 90, 55, 0.16)',
  },
  warmAuraInner: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 132, 66, 0.22)',
  },
  logoCard: {
    width: 104,
    height: 104,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: COLORS.primary,
    shadowColor: '#F05A37',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.30,
    shadowRadius: 20,
    elevation: 8,
  },
  logoImg: { width: '100%', height: '100%' },
  sub: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', maxWidth: 300, lineHeight: 20 },
  dismissBtn: { width: '100%', paddingVertical: 18, marginTop: 8 },
  missionPreviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    maxWidth: 330,
  },
  missionChip: {
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  missionChipTxt: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
});
