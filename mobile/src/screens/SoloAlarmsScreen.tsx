import React from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  AlarmClock,
  Flame,
  Globe,
  Music,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  WifiOff,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ALARM_SOUND_OPTIONS } from '../lib/alarmAudio';
import { formatMissionLabel, formatPunishmentSummary } from '../lib/missionLabels';
import { ActivePunishment, SharedAlarm, UserProfile } from '../lib/types';
import { FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  user: UserProfile;
  alarms: SharedAlarm[];
  activePunishments: ActivePunishment[];
  isOfflineMode: boolean;
  onOpenBuilder: () => void;
  onToggleAlarm: (alarmId: string) => void;
  onDeleteAlarm: (alarmId: string) => void;
  onTriggerAlarmNow: (alarm: SharedAlarm) => void;
  onOpenPunishments: () => void;
  onSwitchOnline?: () => void;
}

export function SoloAlarmsScreen({
  user,
  alarms,
  activePunishments,
  isOfflineMode,
  onOpenBuilder,
  onToggleAlarm,
  onDeleteAlarm,
  onTriggerAlarmNow,
  onOpenPunishments,
  onSwitchOnline,
}: Props) {
  const { t, lang } = useI18n();
  const completedMod = (user.completed_challenges ?? 0) % 10;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideView style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.offlineBadge}>
            <WifiOff size={12} color={COLORS.mint} />
            <Text style={styles.offlineBadgeText}>{t.solo.offlineReady}</Text>
          </View>
          <Text style={styles.title}>{t.solo.title}</Text>
          <Text style={styles.sub}>{t.solo.subtitle}</Text>
        </View>
      </FadeSlideView>

      {activePunishments.length > 0 && (
        <FadeSlideView delay={35}>
          <SpringButton style={styles.penaltyBanner} onPress={onOpenPunishments}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={22} color={COLORS.crimson} />
              <View style={{ flex: 1 }}>
                <Text style={styles.penaltyTitle}>
                  {t.home.activePenaltyTitle} ({activePunishments.length})
                </Text>
                <Text style={styles.penaltySub}>{t.home.activePenaltySub}</Text>
              </View>
            </View>
            <View style={styles.redeemPill}>
              <Text style={styles.redeemPillText}>{t.home.redeemNow}</Text>
            </View>
          </SpringButton>
        </FadeSlideView>
      )}

      <FadeSlideView delay={50} style={styles.statsGrid}>
        <View style={[UI.card, styles.statBox]}>
          <Flame size={17} color={COLORS.amber} />
          <Text style={styles.statNum}>{user.streak}</Text>
          <Text style={styles.statLbl}>{t.home.statsStreak}</Text>
        </View>
        <View style={[UI.card, styles.statBox]}>
          <Trophy size={17} color={COLORS.mint} />
          <Text style={styles.statNum}>{user.wins}</Text>
          <Text style={styles.statLbl}>{t.home.statsWins}</Text>
        </View>
        <View style={[UI.card, styles.statBox]}>
          <Sparkles size={17} color={COLORS.violet} />
          <Text style={styles.statNum}>{user.vacation_passes}</Text>
          <Text style={styles.statLbl}>{t.home.statsJoker}</Text>
          <Text style={styles.jokerSub}>
            {completedMod}/10 {t.home.jokerProgress}
          </Text>
        </View>
      </FadeSlideView>

      <FadeSlideView delay={80}>
        <SpringButton style={UI.mintBtn} onPress={onOpenBuilder}>
          <Plus size={18} color="#041A13" />
          <Text style={UI.mintBtnText}>{t.solo.addAlarmBtn.replace(/^\+\s*/, '')}</Text>
        </SpringButton>
      </FadeSlideView>

      <FadeSlideView delay={110} style={{ gap: 12 }}>
        {alarms.length === 0 ? (
          <View style={[UI.cardElevated, { alignItems: 'center', gap: 10, paddingVertical: 28 }]}>
            <AlarmClock size={36} color={COLORS.primary} />
            <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              {t.solo.noAlarms}
            </Text>
          </View>
        ) : (
          alarms.map((a) => {
            const fallbackSound = ALARM_SOUND_OPTIONS.find((s) => s.id === a.sound);
            const ringtoneLabel =
              a.system_ringtone_title ||
              (lang === 'sr' ? fallbackSound?.labelSr : fallbackSound?.label) ||
              t.builder.defaultPhoneRingtone;

            return (
              <View key={a.id} style={UI.cardElevated}>
                <View style={styles.alarmTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.clock}>
                      {String(a.hour).padStart(2, '0')}:{String(a.minute).padStart(2, '0')}
                    </Text>
                    <Text style={styles.alarmTitle}>{a.title}</Text>
                  </View>
                  <Switch
                    value={a.enabled}
                    onValueChange={() => onToggleAlarm(a.id)}
                    trackColor={{ false: '#23263B', true: COLORS.mint }}
                  />
                </View>

                <View style={styles.ringtonePill}>
                  <Music size={13} color={COLORS.mint} />
                  <Text style={styles.ringtoneText} numberOfLines={1}>
                    {ringtoneLabel}
                  </Text>
                </View>

                <Text style={styles.metaText}>
                  {a.missions.map((m) => formatMissionLabel(m.config, t)).join(' → ')}
                </Text>
                {a.punishments.length > 0 && (
                  <Text style={styles.penaltyMeta}>
                    {a.punishments.map((p) => formatPunishmentSummary(p, t)).join(' · ')}
                  </Text>
                )}

                <View style={styles.actionsRow}>
                  <SpringButton
                    style={[UI.primaryBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={() => onTriggerAlarmNow(a)}
                  >
                    <Play size={15} color="#FFFFFF" />
                    <Text style={UI.primaryBtnText}>{t.solo.testNowBtn}</Text>
                  </SpringButton>
                  <SpringButton
                    style={[UI.dangerBtn, { paddingHorizontal: 14, paddingVertical: 11 }]}
                    onPress={() => onDeleteAlarm(a.id)}
                    accessibilityLabel="Delete solo alarm"
                  >
                    <Trash2 size={16} color={COLORS.crimson} />
                  </SpringButton>
                </View>
              </View>
            );
          })
        )}
      </FadeSlideView>

      {isOfflineMode && onSwitchOnline && (
        <FadeSlideView delay={140} style={[UI.card, { gap: 10 }]}>
          <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>{t.solo.connectOnlineDesc}</Text>
          <SpringButton style={UI.secondaryBtn} onPress={onSwitchOnline}>
            <Globe size={15} color={COLORS.text} />
            <Text style={UI.secondaryBtnText}>{t.solo.switchOnlineBtn}</Text>
          </SpringButton>
        </FadeSlideView>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 42 },
  header: { paddingTop: 4, gap: 4 },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.mintSoft,
    borderColor: 'rgba(46, 229, 181, 0.35)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 4,
  },
  offlineBadgeText: { color: COLORS.mint, fontSize: 11, fontWeight: '800' },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.4 },
  sub: { color: COLORS.textMuted, fontSize: 13, lineHeight: 18 },
  penaltyBanner: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(255, 59, 107, 0.5)',
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  penaltyTitle: { color: COLORS.crimson, fontWeight: '900', fontSize: 15 },
  penaltySub: { color: COLORS.text, fontSize: 12, marginTop: 2 },
  redeemPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.crimson,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  redeemPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 12 },
  statNum: { color: COLORS.text, fontSize: 22, fontWeight: '900', marginTop: 2 },
  statLbl: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  jokerSub: { color: COLORS.textDim, fontSize: 10, fontWeight: '700' },
  alarmTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clock: { color: COLORS.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  alarmTitle: { color: COLORS.textMuted, fontSize: 14, fontWeight: '700', marginTop: 2 },
  ringtonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 8,
    backgroundColor: COLORS.mintSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  ringtoneText: { color: COLORS.mint, fontSize: 12, fontWeight: '800', maxWidth: 240 },
  metaText: { color: COLORS.text, fontSize: 12, fontWeight: '600', marginTop: 8, lineHeight: 17 },
  penaltyMeta: { color: COLORS.amber, fontSize: 12, fontWeight: '700', marginTop: 4 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'center' },
});
