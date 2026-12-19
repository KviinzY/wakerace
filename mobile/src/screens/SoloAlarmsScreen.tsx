import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  AlarmClock,
  Award,
  Bed,
  ChevronRight,
  Dumbbell,
  Flame,
  Globe,
  Lock,
  Minus,
  Music,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldOff,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ALARM_SOUND_OPTIONS } from '../lib/alarmAudio';
import { NextAlarmOccurrence } from '../lib/alarmTime';
import { formatMissionLabel, formatPunishmentSummary } from '../lib/missionLabels';
import { pickSystemRingtone, PRESET_BLOCKED_APPS } from '../lib/nativeBlocker';
import { DayGrade } from '../lib/recapStore';
import { saveDefaultRingtone } from '../lib/soloStore';
import {
  ActivePunishment,
  DailyDropsConfig,
  MissionStep,
  newUuid,
  PunishmentConfig,
  ScheduledDailyDrop,
  SharedAlarm,
  UserProfile,
} from '../lib/types';
import { MissionEditorList } from '../components/MissionEditorList';
import { FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';
import { WeekdayPicker } from '../components/WeekdayPicker';

interface Props {
  user: UserProfile;
  alarms: SharedAlarm[];
  activePunishments: ActivePunishment[];
  dailyConfig: DailyDropsConfig;
  scheduledDrops: ScheduledDailyDrop[];
  isOfflineMode: boolean;
  initialTab?: 'alarms' | 'quick' | 'daily';
  onOpenBuilder: () => void;
  onToggleAlarm: (alarmId: string) => void;
  onDeleteAlarm: (alarmId: string) => void;
  onTriggerAlarmNow: (alarm: SharedAlarm) => void;
  onStartQuickChallenge: (missions: MissionStep[], punishments: PunishmentConfig[]) => void;
  onUpdateDailyDrops: (nextCfg: DailyDropsConfig, forceReroll?: boolean) => Promise<void>;
  onRerollDailyDrops: () => Promise<void>;
  onTestDropNow: () => void;
  onOpenPunishments: () => void;
  onOpenRecap?: () => void;
  todayGrade?: DayGrade;
  todayReps?: number;
  questsDoneCount?: number;
  rankLabel?: string;
  nextAlarm?: NextAlarmOccurrence | null;
  onSwitchOnline?: () => void;
}

type QuickPresetId = 'push_plank' | 'dips_push' | 'squat_jack' | 'bed_push';

function makeQuickPunishment(mode: 'none' | 'apps' | 'lockdown'): PunishmentConfig[] {
  if (mode === 'lockdown') {
    return [
      {
        type: 'phone_lockdown',
        duration_minutes: 60,
        allow_emergency_calls: true,
        redemption: { type: 'pose_exercise', exercise: 'pushups', target: 25 },
      },
    ];
  }
  if (mode === 'apps') {
    return [
      {
        type: 'app_block',
        apps: PRESET_BLOCKED_APPS.filter((a) => a.category === 'Social').map((a) => ({
          display_name: a.displayName,
          android_package: a.packageId,
          ios_bundle_id: a.packageId,
          category: a.category,
        })),
        duration_mode: { mode: 'until_redemption' },
        redemption: { type: 'pose_exercise', exercise: 'pushups', target: 25 },
      },
    ];
  }
  return [];
}

export function SoloAlarmsScreen({
  user,
  alarms,
  activePunishments,
  dailyConfig,
  scheduledDrops,
  isOfflineMode,
  initialTab = 'alarms',
  onOpenBuilder,
  onToggleAlarm,
  onDeleteAlarm,
  onTriggerAlarmNow,
  onStartQuickChallenge,
  onUpdateDailyDrops,
  onRerollDailyDrops,
  onTestDropNow,
  onOpenPunishments,
  onOpenRecap,
  todayGrade = 'C',
  todayReps = 0,
  questsDoneCount = 0,
  rankLabel = 'Bronze Lv.1',
  nextAlarm = null,
  onSwitchOnline,
}: Props) {
  const { t, lang } = useI18n();
  const [soloTab, setSoloTab] = useState<'alarms' | 'quick' | 'daily'>(initialTab);

  useEffect(() => {
    setSoloTab(initialTab);
  }, [initialTab]);

  // Manual Quick Challenge state
  const [activePreset, setActivePreset] = useState<QuickPresetId | null>('push_plank');
  const [quickMissions, setQuickMissions] = useState<MissionStep[]>([
    { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
    { id: newUuid(), config: { type: 'pose_exercise', exercise: 'plank_seconds', target: 30 } },
  ]);
  const [quickPenalty, setQuickPenalty] = useState<'none' | 'apps' | 'lockdown'>('none');

  const todayArmedCount = scheduledDrops.filter(
    (d) => !d.triggered && d.trigger_at_ms > Date.now()
  ).length;

  const currentDailyPenaltyKind: 'none' | 'apps' | 'lockdown' = dailyConfig.punishments.some(
    (p) => p.type === 'phone_lockdown'
  )
    ? 'lockdown'
    : dailyConfig.punishments.some((p) => p.type === 'app_block')
      ? 'apps'
      : 'none';

  const applyQuickPreset = (kind: QuickPresetId) => {
    setActivePreset(kind);
    if (kind === 'push_plank') {
      setQuickMissions([
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'plank_seconds', target: 30 } },
      ]);
    } else if (kind === 'dips_push') {
      setQuickMissions([
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'chair_dips', target: 10 } },
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
      ]);
    } else if (kind === 'squat_jack') {
      setQuickMissions([
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'squats', target: 20 } },
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'jumping_jacks', target: 20 } },
      ]);
    } else {
      setQuickMissions([
        {
          id: newUuid(),
          config: { type: 'photo_proof', preset: 'made_bed', verification: 'ai_with_peer_fallback' },
        },
        { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 15 } },
      ]);
    }
  };

  const quickPresets: {
    id: QuickPresetId;
    title: string;
    detail: string;
    tag: string;
    Icon: typeof Flame;
  }[] = [
    {
      id: 'push_plank',
      title: lang === 'sr' ? 'Core & Grudi' : 'Core & Chest',
      detail: lang === 'sr' ? '10 Sklekova · 30s Plank' : '10 Push-ups · 30s Plank',
      tag: 'AI',
      Icon: Flame,
    },
    {
      id: 'dips_push',
      title: lang === 'sr' ? 'Gornji Deo' : 'Upper Burn',
      detail: lang === 'sr' ? '10 Propadanja · 10 Sklek.' : '10 Dips · 10 Push-ups',
      tag: 'AI',
      Icon: Dumbbell,
    },
    {
      id: 'squat_jack',
      title: lang === 'sr' ? 'Noge & Kardio' : 'Legs & Cardio',
      detail: lang === 'sr' ? '20 Čučnjeva · 20 Jacks' : '20 Squats · 20 Jacks',
      tag: 'AI',
      Icon: Zap,
    },
    {
      id: 'bed_push',
      title: lang === 'sr' ? 'Jutarnji Start' : 'Morning Start',
      detail: lang === 'sr' ? 'Krevet · 15 Sklekova' : 'Made Bed · 15 Push-ups',
      tag: lang === 'sr' ? 'Foto' : 'Mix',
      Icon: Bed,
    },
  ];

  const penaltyOptions = [
    { key: 'none' as const, label: t.solo.dailyPenaltyNone, Icon: ShieldOff },
    { key: 'apps' as const, label: t.solo.dailyPenaltyApps, Icon: Lock },
    { key: 'lockdown' as const, label: t.solo.dailyPenaltyLockdown, Icon: Smartphone },
  ];

  const toggleDailyDay = (day: number) => {
    const nextDays = dailyConfig.active_days.includes(day)
      ? dailyConfig.active_days.length > 1
        ? dailyConfig.active_days.filter((d) => d !== day)
        : dailyConfig.active_days
      : [...dailyConfig.active_days, day];
    void onUpdateDailyDrops({ ...dailyConfig, active_days: nextDays }, true);
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Compact Top Bar + Inline Stats */}
      <FadeSlideView style={styles.topHeader}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>WakeRace Solo</Text>
          <View style={styles.offlinePill}>
            <WifiOff size={11} color={COLORS.mint} />
            <Text style={styles.offlinePillText}>{t.solo.soloBadge}</Text>
          </View>
        </View>

        <View style={styles.compactStats}>
          <View style={styles.statChip}>
            <Flame size={13} color={COLORS.amber} />
            <Text style={styles.statChipVal}>{user.streak}</Text>
          </View>
          <View style={styles.statChip}>
            <Trophy size={13} color={COLORS.mint} />
            <Text style={styles.statChipVal}>{user.wins}</Text>
          </View>
          <View style={styles.statChip}>
            <Sparkles size={13} color={COLORS.violet} />
            <Text style={styles.statChipVal}>{user.vacation_passes}</Text>
          </View>
        </View>
      </FadeSlideView>

      <FadeSlideView delay={15} style={styles.nextAlarmPill}>
        <AlarmClock size={14} color={nextAlarm ? COLORS.mint : COLORS.textDim} />
        <Text style={styles.nextAlarmText} numberOfLines={1}>
          {nextAlarm
            ? `${t.home.nextAlarmTitle}: ${String(nextAlarm.alarm.hour).padStart(2, '0')}:${String(
                nextAlarm.alarm.minute
              ).padStart(2, '0')} (${t.home.nextAlarmIn} ${nextAlarm.hoursLeft}h ${nextAlarm.minsLeft}m)`
            : `${t.home.nextAlarmTitle}: ${t.home.nextAlarmNone}`}
        </Text>
      </FadeSlideView>

      {activePunishments.length > 0 && (
        <FadeSlideView delay={30}>
          <SpringButton style={styles.penaltyBanner} onPress={onOpenPunishments}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={20} color={COLORS.crimson} />
              <View style={{ flex: 1 }}>
                <Text style={styles.penaltyTitle}>
                  {t.home.activePenaltyTitle} ({activePunishments.length})
                </Text>
                <Text style={styles.penaltySub}>{t.home.activePenaltySub}</Text>
              </View>
              <View style={styles.redeemPill}>
                <Text style={styles.redeemPillText}>{t.home.redeemNow}</Text>
              </View>
            </View>
          </SpringButton>
        </FadeSlideView>
      )}

      {onOpenRecap && (
        <FadeSlideView delay={35}>
          <SpringButton
            style={[UI.card, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }]}
            onPress={onOpenRecap}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 11,
                backgroundColor: COLORS.mintSoft,
                borderWidth: 1,
                borderColor: COLORS.mint,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: COLORS.mint, fontWeight: '900', fontSize: 16 }}>{todayGrade}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 14 }}>
                {t.recap.homeCardTitle}
              </Text>
              <Text style={{ color: COLORS.textMuted, fontSize: 11 }}>
                {todayReps} {t.friends.repsUnit} · {questsDoneCount}/3 Quests · {rankLabel}
              </Text>
            </View>
            <Award size={16} color={COLORS.mint} />
            <ChevronRight size={16} color={COLORS.mint} />
          </SpringButton>
        </FadeSlideView>
      )}

      {/* Prominent 3-Card Hero Mode Selector */}
      <View style={styles.heroModesRow}>
        <SpringButton
          style={[styles.heroModeCard, soloTab === 'alarms' && styles.heroModeCardMint]}
          onPress={() => setSoloTab('alarms')}
        >
          <View
            style={[
              styles.heroModeIcon,
              soloTab === 'alarms' && { backgroundColor: COLORS.mint, borderColor: COLORS.mint },
            ]}
          >
            <AlarmClock size={18} color={soloTab === 'alarms' ? '#FFFFFF' : COLORS.mint} />
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heroModeTitle, soloTab === 'alarms' && { color: COLORS.text }]}
          >
            {t.solo.tabAlarms}
          </Text>
          <Text style={styles.heroModeSub} numberOfLines={1}>
            {alarms.length > 0 ? `${alarms.length} set` : t.solo.tabAlarmsSub}
          </Text>
        </SpringButton>

        <SpringButton
          style={[styles.heroModeCard, soloTab === 'quick' && styles.heroModeCardPrimary]}
          onPress={() => setSoloTab('quick')}
        >
          <View
            style={[
              styles.heroModeIcon,
              soloTab === 'quick' && { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
            ]}
          >
            <Zap size={18} color={soloTab === 'quick' ? '#FFFFFF' : COLORS.primary} />
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heroModeTitle, soloTab === 'quick' && { color: COLORS.text }]}
          >
            {t.solo.tabQuick}
          </Text>
          <Text style={styles.heroModeSub} numberOfLines={1}>
            {t.solo.tabQuickSub}
          </Text>
        </SpringButton>

        <SpringButton
          style={[styles.heroModeCard, soloTab === 'daily' && styles.heroModeCardAmber]}
          onPress={() => setSoloTab('daily')}
        >
          <View
            style={[
              styles.heroModeIcon,
              soloTab === 'daily' && { backgroundColor: COLORS.amber, borderColor: COLORS.amber },
            ]}
          >
            <Sparkles size={18} color={soloTab === 'daily' ? '#FFFFFF' : COLORS.amber} />
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heroModeTitle, soloTab === 'daily' && { color: COLORS.text }]}
          >
            {t.solo.tabDaily}
          </Text>
          <Text style={styles.heroModeSub} numberOfLines={1}>
            {dailyConfig.enabled ? `${todayArmedCount} active` : t.solo.tabDailySub}
          </Text>
        </SpringButton>
      </View>

      {/* TAB 1: ALARMS */}
      {soloTab === 'alarms' && (
        <FadeSlideView key="solo-alarms" style={{ gap: 12 }}>
          <SpringButton style={UI.mintBtn} onPress={onOpenBuilder}>
            <Plus size={18} color="#FFFFFF" />
            <Text style={UI.mintBtnText}>{t.solo.addAlarmBtn.replace(/^\+\s*/, '')}</Text>
          </SpringButton>

          {alarms.length === 0 ? (
            <View style={[UI.cardElevated, { alignItems: 'center', gap: 10, paddingVertical: 28 }]}>
              <AlarmClock size={34} color={COLORS.primary} />
              <Text style={styles.emptyText}>{t.solo.noAlarms}</Text>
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
                      trackColor={{ false: '#D7D0C4', true: COLORS.mint }}
                    />
                  </View>

                  <View style={styles.ringtonePill}>
                    <Music size={12} color={COLORS.mint} />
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
                      style={[UI.primaryBtn, { flex: 1, minHeight: 46, paddingVertical: 11 }]}
                      onPress={() => onTriggerAlarmNow(a)}
                    >
                      <Play size={15} color="#FFFFFF" />
                      <Text style={UI.primaryBtnText}>{t.solo.testNowBtn}</Text>
                    </SpringButton>
                    <SpringButton
                      style={[UI.dangerBtn, { paddingHorizontal: 14, minHeight: 46, paddingVertical: 11 }]}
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
      )}

      {/* TAB 2: MANUAL QUICK CHALLENGE */}
      {soloTab === 'quick' && (
        <FadeSlideView key="solo-quick" style={{ gap: 12 }}>
          <View style={UI.cardElevated}>
            <Text style={styles.sectionTitle}>{t.solo.quickTitle}</Text>
            <Text style={styles.sectionSub}>{t.solo.quickSubtitle}</Text>

            <Text style={styles.fieldLabel}>{t.solo.quickPresetsLabel}</Text>
            <View style={{ gap: 8 }}>
              {[quickPresets.slice(0, 2), quickPresets.slice(2, 4)].map((pair, rIdx) => (
                <View key={`qp-row-${rIdx}`} style={styles.gridRow}>
                  {pair.map(({ id, title, detail, tag, Icon }) => {
                    const active = activePreset === id;
                    return (
                      <SpringButton
                        key={id}
                        style={[styles.quickPresetCard, active && styles.quickPresetCardActive]}
                        onPress={() => applyQuickPreset(id)}
                      >
                        <View style={styles.quickPresetTop}>
                          <View style={[styles.quickPresetIcon, active && styles.quickPresetIconActive]}>
                            <Icon size={15} color={active ? '#FFFFFF' : COLORS.primary} />
                          </View>
                          <View style={[styles.quickPresetTag, active && styles.quickPresetTagActive]}>
                            <Text style={[styles.quickPresetTagTxt, active && { color: COLORS.primary }]}>
                              {tag}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.quickPresetTitle} numberOfLines={1}>
                          {title}
                        </Text>
                        <Text style={styles.quickPresetDetail} numberOfLines={1}>
                          {detail}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          <View style={[UI.cardElevated, styles.missionSpotlightCard]}>
            <MissionEditorList
              missions={quickMissions}
              onChange={(next) => {
                setActivePreset(null);
                setQuickMissions(next);
              }}
              title={t.builder.missionsTitle}
              spotlightBadge={t.builder.missionsSpotlightBadge}
            />
          </View>

          <View style={UI.cardElevated}>
            <Text style={styles.sectionTitle}>{t.solo.quickPenaltyToggle}</Text>
            <Text style={styles.sectionSub}>{t.solo.quickPenaltySub}</Text>
            <View style={[styles.gridRow, { marginTop: 12 }]}>
              {penaltyOptions.map(({ key, label, Icon }) => {
                const active = quickPenalty === key;
                return (
                  <SpringButton
                    key={key}
                    style={[styles.penaltyTile, active && styles.penaltyTileActive]}
                    onPress={() => setQuickPenalty(key)}
                  >
                    <Icon size={15} color={active ? '#FFFFFF' : COLORS.textMuted} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.penaltyTileText, active && { color: '#FFFFFF' }]}
                    >
                      {label}
                    </Text>
                  </SpringButton>
                );
              })}
            </View>
          </View>

          <SpringButton
            style={UI.mintBtn}
            onPress={() => onStartQuickChallenge(quickMissions, makeQuickPunishment(quickPenalty))}
          >
            <Zap size={18} color="#FFFFFF" />
            <Text style={UI.mintBtnText}>{t.solo.quickStartBtn}</Text>
          </SpringButton>
        </FadeSlideView>
      )}

      {/* TAB 3: RANDOM DAILY DROPS */}
      {soloTab === 'daily' && (
        <FadeSlideView key="solo-daily" style={{ gap: 12 }}>
          {/* Master Enable Card */}
          <View style={UI.cardElevated}>
            <View style={styles.alarmTopRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.sectionTitle}>{t.solo.dailyTitle}</Text>
                <Text style={styles.sectionSub}>{t.solo.dailySubtitle}</Text>
              </View>
              <Switch
                value={dailyConfig.enabled}
                onValueChange={(enabled) => void onUpdateDailyDrops({ ...dailyConfig, enabled }, true)}
                trackColor={{ false: '#D7D0C4', true: COLORS.mint }}
              />
            </View>

            {dailyConfig.enabled && (
              <View style={styles.armedBox}>
                <Text style={styles.armedText}>
                  ⚡ {todayArmedCount} {t.solo.dailyArmedBadge}
                </Text>
              </View>
            )}

            <View style={styles.equalActionsRow}>
              <SpringButton
                style={[UI.secondaryBtn, styles.equalActionBtn]}
                onPress={() => void onRerollDailyDrops()}
              >
                <RefreshCw size={14} color={COLORS.mint} />
                <Text style={UI.secondaryBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  {t.solo.dailyRerollBtn}
                </Text>
              </SpringButton>
              <SpringButton
                style={[UI.primaryBtn, styles.equalActionBtn]}
                onPress={onTestDropNow}
              >
                <Play size={14} color="#FFFFFF" />
                <Text style={UI.primaryBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  {t.solo.dailyTestNowBtn}
                </Text>
              </SpringButton>
            </View>
          </View>

          {/* Schedule & Window Card */}
          <View style={UI.cardElevated}>
            <View style={styles.stepperRow}>
              <Text style={styles.stepperLabel}>{t.solo.dailyCountLabel}</Text>
              <View style={styles.stepperGroup}>
                <SpringButton
                  style={styles.stepBtn}
                  onPress={() =>
                    void onUpdateDailyDrops(
                      { ...dailyConfig, drops_per_day: Math.max(1, dailyConfig.drops_per_day - 1) },
                      true
                    )
                  }
                >
                  <Minus size={14} color={COLORS.text} />
                </SpringButton>
                <Text style={styles.stepVal}>{dailyConfig.drops_per_day}</Text>
                <SpringButton
                  style={styles.stepBtn}
                  onPress={() =>
                    void onUpdateDailyDrops(
                      { ...dailyConfig, drops_per_day: Math.min(6, dailyConfig.drops_per_day + 1) },
                      true
                    )
                  }
                >
                  <Plus size={14} color={COLORS.text} />
                </SpringButton>
              </View>
            </View>

            <View style={styles.timingRow}>
              <View style={styles.timingTile}>
                <Text style={styles.timingLabel}>{t.solo.dailyWindowFrom}</Text>
                <View style={styles.stepperGroupCentered}>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() =>
                      void onUpdateDailyDrops(
                        {
                          ...dailyConfig,
                          window_start_hour: Math.max(0, dailyConfig.window_start_hour - 1),
                        },
                        true
                      )
                    }
                  >
                    <Minus size={13} color={COLORS.text} />
                  </SpringButton>
                  <Text style={styles.stepVal}>
                    {String(dailyConfig.window_start_hour).padStart(2, '0')}:00
                  </Text>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() =>
                      void onUpdateDailyDrops(
                        {
                          ...dailyConfig,
                          window_start_hour: Math.min(
                            dailyConfig.window_end_hour - 1,
                            dailyConfig.window_start_hour + 1
                          ),
                        },
                        true
                      )
                    }
                  >
                    <Plus size={13} color={COLORS.text} />
                  </SpringButton>
                </View>
              </View>

              <View style={styles.timingTile}>
                <Text style={styles.timingLabel}>{t.solo.dailyWindowTo}</Text>
                <View style={styles.stepperGroupCentered}>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() =>
                      void onUpdateDailyDrops(
                        {
                          ...dailyConfig,
                          window_end_hour: Math.max(
                            dailyConfig.window_start_hour + 1,
                            dailyConfig.window_end_hour - 1
                          ),
                        },
                        true
                      )
                    }
                  >
                    <Minus size={13} color={COLORS.text} />
                  </SpringButton>
                  <Text style={styles.stepVal}>
                    {String(dailyConfig.window_end_hour).padStart(2, '0')}:00
                  </Text>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() =>
                      void onUpdateDailyDrops(
                        {
                          ...dailyConfig,
                          window_end_hour: Math.min(23, dailyConfig.window_end_hour + 1),
                        },
                        true
                      )
                    }
                  >
                    <Plus size={13} color={COLORS.text} />
                  </SpringButton>
                </View>
              </View>
            </View>

            <Text style={styles.fieldLabel}>{t.solo.dailyActiveDays}</Text>
            <WeekdayPicker selectedDays={dailyConfig.active_days} onToggle={toggleDailyDay} />

            <Text style={styles.fieldLabel}>{t.solo.dailyModeLabel}</Text>
            <SlidingTabBar
              variant="segment"
              activeKey={dailyConfig.mode}
              onSelect={(mode) => void onUpdateDailyDrops({ ...dailyConfig, mode }, true)}
              items={[
                { key: 'random_one', label: t.solo.dailyModeRandom },
                { key: 'all_missions', label: t.solo.dailyModeAll },
              ]}
            />

            <Text style={styles.fieldLabel}>{t.builder.deadlineShort}</Text>
            <View style={styles.gridRow}>
              {([10, 15, 30] as const).map((m) => {
                const active = dailyConfig.deadline_minutes === m;
                return (
                  <SpringButton
                    key={m}
                    style={[styles.deadlineTile, active && styles.deadlineTileActive]}
                    onPress={() => void onUpdateDailyDrops({ ...dailyConfig, deadline_minutes: m }, false)}
                  >
                    <Text style={[styles.deadlineTileTxt, active && { color: '#FFFFFF' }]}>
                      {m}m
                    </Text>
                  </SpringButton>
                );
              })}
            </View>
          </View>

          {/* Pool of Challenges */}
          <View style={[UI.cardElevated, styles.missionSpotlightCard]}>
            <MissionEditorList
              missions={dailyConfig.missions}
              onChange={(missions) => void onUpdateDailyDrops({ ...dailyConfig, missions }, true)}
              title={t.solo.dailyPoolTitle}
              spotlightBadge={t.builder.missionsSpotlightBadge}
            />
          </View>

          {/* Daily Drop Sound & Penalty */}
          <View style={UI.cardElevated}>
            <View style={styles.ringtoneRow}>
              <View style={styles.ringtoneIconCircle}>
                <Music size={17} color={COLORS.mint} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.ringtoneCardTitle}>{t.builder.ringtoneSection}</Text>
                <Text style={styles.ringtoneCardVal} numberOfLines={1}>
                  {dailyConfig.system_ringtone_title || t.builder.defaultPhoneRingtone}
                </Text>
              </View>
              <SpringButton
                style={[UI.secondaryBtn, { paddingVertical: 9, paddingHorizontal: 14 }]}
                onPress={async () => {
                  const picked = await pickSystemRingtone(dailyConfig.system_ringtone_uri);
                  if (picked) {
                    saveDefaultRingtone(picked).catch(() => {});
                    await onUpdateDailyDrops(
                      {
                        ...dailyConfig,
                        system_ringtone_uri: picked.uri,
                        system_ringtone_title: picked.title,
                      },
                      true
                    );
                  }
                }}
              >
                <Text style={UI.secondaryBtnText}>{t.builder.changeRingtoneBtn}</Text>
              </SpringButton>
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t.solo.dailyPenaltyLabel}</Text>
            <View style={styles.gridRow}>
              {penaltyOptions.map(({ key, label, Icon }) => {
                const active = currentDailyPenaltyKind === key;
                return (
                  <SpringButton
                    key={key}
                    style={[styles.penaltyTile, active && styles.penaltyTileActive]}
                    onPress={() =>
                      void onUpdateDailyDrops(
                        { ...dailyConfig, punishments: makeQuickPunishment(key) },
                        false
                      )
                    }
                  >
                    <Icon size={15} color={active ? '#FFFFFF' : COLORS.textMuted} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.penaltyTileText, active && { color: '#FFFFFF' }]}
                    >
                      {label}
                    </Text>
                  </SpringButton>
                );
              })}
            </View>
          </View>
        </FadeSlideView>
      )}

      {isOfflineMode && onSwitchOnline && (
        <SpringButton style={[UI.secondaryBtn, { marginTop: 4 }]} onPress={onSwitchOnline}>
          <Globe size={15} color={COLORS.mint} />
          <Text style={UI.secondaryBtnText}>{t.solo.switchOnlineBtn}</Text>
        </SpringButton>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 42 },
  topHeader: { gap: 10, paddingTop: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: COLORS.text, fontSize: 25, fontWeight: '900', letterSpacing: -0.4 },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.mintSoft,
    borderColor: 'rgba(22, 156, 107, 0.3)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  offlinePillText: { color: COLORS.mint, fontSize: 10, fontWeight: '900' },
  nextAlarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  nextAlarmText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '800', flex: 1 },
  compactStats: { flexDirection: 'row', gap: 8 },
  statChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
  },
  statChipVal: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  penaltyBanner: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(220, 53, 69, 0.45)',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 12,
  },
  penaltyTitle: { color: COLORS.crimson, fontWeight: '900', fontSize: 14 },
  penaltySub: { color: COLORS.text, fontSize: 11, marginTop: 1 },
  redeemPill: {
    backgroundColor: COLORS.crimson,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  redeemPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  emptyText: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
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
  equalActionsRow: { flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'stretch' },
  equalActionBtn: { flex: 1, minHeight: 46, paddingVertical: 11, paddingHorizontal: 10 },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  sectionSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 3, lineHeight: 17 },
  fieldLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  gridRow: { flexDirection: 'row', gap: 8, width: '100%' },
  missionSpotlightCard: {
    borderColor: 'rgba(240, 90, 55, 0.42)',
    borderWidth: 1.5,
    backgroundColor: '#FFFDFB',
  },
  quickPresetCard: {
    flex: 1,
    gap: 5,
    padding: 12,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  quickPresetCardActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#FFF7F3',
  },
  quickPresetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  quickPresetIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPresetIconActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  quickPresetTag: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  quickPresetTagActive: {
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.primarySoft,
  },
  quickPresetTagTxt: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800' },
  quickPresetTitle: { color: COLORS.text, fontSize: 13, fontWeight: '900' },
  quickPresetDetail: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  penaltyTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  penaltyTileActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  penaltyTileText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  deadlineTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  deadlineTileActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  deadlineTileTxt: { color: COLORS.textMuted, fontSize: 13, fontWeight: '900' },
  armedBox: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: 'rgba(22, 156, 107, 0.3)',
  },
  armedText: { color: COLORS.mint, fontSize: 12, fontWeight: '800' },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  stepperLabel: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  stepperGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperGroupCentered: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: { color: COLORS.primary, fontSize: 15, fontWeight: '900', minWidth: 32, textAlign: 'center' },
  timingRow: { flexDirection: 'row', gap: 10 },
  timingTile: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 8,
  },
  timingLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  heroModesRow: { flexDirection: 'row', gap: 8 },
  heroModeCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 18,
    backgroundColor: COLORS.glass,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    gap: 6,
  },
  heroModeCardMint: {
    backgroundColor: COLORS.mintSoft,
    borderColor: COLORS.mint,
  },
  heroModeCardPrimary: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  heroModeCardAmber: {
    backgroundColor: COLORS.amberSoft,
    borderColor: COLORS.amber,
  },
  heroModeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroModeTitle: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },
  heroModeSub: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  ringtoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ringtoneIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: 'rgba(22, 156, 107, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringtoneCardTitle: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  ringtoneCardVal: { color: COLORS.mint, fontSize: 14, fontWeight: '900' },
});
