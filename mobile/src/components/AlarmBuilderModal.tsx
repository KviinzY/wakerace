import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Gauge,
  Globe,
  Layers,
  Lock,
  MessageCircle,
  Moon,
  Music,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  TimerOff,
  Users,
  Volume2,
  X,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { computeOptimalBedtimes } from '../lib/alarmTime';
import { ApiClient } from '../lib/api';
import { ALARM_SOUND_OPTIONS, playToneBurst } from '../lib/alarmAudio';
import {
  getDefaultAlarmRingtone,
  pickSystemRingtone,
  PRESET_BLOCKED_APPS,
  scheduleAlarm,
} from '../lib/nativeBlocker';
import { loadDefaultRingtone, saveDefaultRingtone, SOLO_ROOM_ID } from '../lib/soloStore';
import {
  AlarmSound,
  BlockDurationMode,
  LoserRule,
  MissionConfig,
  MissionStep,
  newUuid,
  PunishmentConfig,
  SharedAlarm,
} from '../lib/types';
import { MissionEditorList } from './MissionEditorList';
import { SpringButton } from './Motion';
import { TimeWheelPicker } from './TimeWheelPicker';
import { TopographicBackdrop } from './TopographicBackdrop';
import { WeekdayPicker } from './WeekdayPicker';

interface Props {
  visible: boolean;
  api?: ApiClient | null;
  roomId: string;
  localSoloMode?: boolean;
  onSaveLocalAlarm?: (alarm: SharedAlarm) => Promise<void>;
  onClose: () => void;
  onSaved: () => void;
}

type RedemptionPresetKey =
  | 'pushups'
  | 'chair_dips'
  | 'squats'
  | 'situps'
  | 'burpees'
  | 'high_knees'
  | 'lunges'
  | 'plank_seconds'
  | 'wall_sit_seconds'
  | 'jumping_jacks'
  | 'step_walk'
  | 'math_sprint';

const REDEMPTION_OPTIONS: {
  key: RedemptionPresetKey;
  defaultTarget: string;
  en: string;
  sr: string;
}[] = [
  { key: 'pushups', defaultTarget: '25', en: 'Push-ups', sr: 'Sklekovi' },
  { key: 'burpees', defaultTarget: '15', en: 'Burpees', sr: 'Burpees' },
  { key: 'chair_dips', defaultTarget: '25', en: 'Chair Dips', sr: 'Propadanja' },
  { key: 'squats', defaultTarget: '40', en: 'Squats', sr: 'Čučnjevi' },
  { key: 'lunges', defaultTarget: '24', en: 'Lunges', sr: 'Iskoraci' },
  { key: 'high_knees', defaultTarget: '40', en: 'High Knees', sr: 'Kolena' },
  { key: 'situps', defaultTarget: '30', en: 'Sit-ups', sr: 'Trbušnjaci' },
  { key: 'plank_seconds', defaultTarget: '60', en: 'Plank (s)', sr: 'Plank (s)' },
  { key: 'wall_sit_seconds', defaultTarget: '60', en: 'Wall Sit (s)', sr: 'Zid (s)' },
  { key: 'jumping_jacks', defaultTarget: '50', en: 'Jacks', sr: 'Jacks' },
  { key: 'step_walk', defaultTarget: '200', en: 'Steps', sr: 'Koraci' },
  { key: 'math_sprint', defaultTarget: '10', en: 'Hard Math', sr: 'Matematika' },
];

function chunkRows<T>(items: T[], cols: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }
  return rows;
}

export function AlarmBuilderModal({
  visible,
  api,
  roomId,
  localSoloMode = false,
  onSaveLocalAlarm,
  onClose,
  onSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t, lang } = useI18n();

  const [title, setTitle] = useState('07:00 Morning Alarm');
  const [hour, setHour] = useState(7);
  const [minute, setMinute] = useState(0);
  const [repeatDays, setRepeatDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);

  const [sound, setSound] = useState<AlarmSound>('apple_radar');
  const [showWebSounds, setShowWebSounds] = useState(false);
  const [systemRingtoneUri, setSystemRingtoneUri] = useState<string>('default');
  const [systemRingtoneTitle, setSystemRingtoneTitle] = useState<string>('Phone Default Alarm');

  const [lockMins, setLockMins] = useState('30');
  const [timeoutMins, setTimeoutMins] = useState('15');
  const [wakeUpCheck, setWakeUpCheck] = useState(true);

  const [missions, setMissions] = useState<MissionStep[]>([
    { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
    {
      id: newUuid(),
      config: { type: 'photo_proof', preset: 'made_bed', verification: 'ai_with_peer_fallback' },
    },
  ]);

  const [loserRuleType, setLoserRuleType] = useState<
    'smart_group_size' | 'fixed_bottom_n' | 'dnf_only' | 'trailing_winner'
  >('smart_group_size');

  // Punishments
  const [phoneLockdown, setPhoneLockdown] = useState(false);
  const [lockdownMins, setLockdownMins] = useState<30 | 60 | 120 | 240>(60);
  const [blockAppsEnabled, setBlockAppsEnabled] = useState(true);
  const [selectedApps, setSelectedApps] = useState<string[]>([
    'com.whatsapp',
    'com.instagram.android',
    'com.zhiliaoapp.musically',
  ]);
  const [blockDuration, setBlockDuration] = useState<
    'hours' | 'until_end_of_day' | 'until_redemption'
  >('until_redemption');
  const [redemptionType, setRedemptionType] = useState<RedemptionPresetKey>('pushups');
  const [redemptionTarget, setRedemptionTarget] = useState('25');

  const [showExtraPunishments, setShowExtraPunishments] = useState(false);
  const [wakeUpTax, setWakeUpTax] = useState('');
  const [coldShower, setColdShower] = useState(false);
  const [earlyAlarm, setEarlyAlarm] = useState(false);
  const [earlyAlarmMins, setEarlyAlarmMins] = useState<15 | 30 | 60>(30);
  const [publicRoast, setPublicRoast] = useState(false);
  const [shameBadge, setShameBadge] = useState(false);
  const [mandatorySelfie, setMandatorySelfie] = useState(false);
  const [sabotage, setSabotage] = useState(false);
  const [customDare, setCustomDare] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    loadDefaultRingtone()
      .then(async (saved) => {
        if (saved?.uri) {
          setSystemRingtoneUri(saved.uri);
          setSystemRingtoneTitle(saved.title);
          return;
        }
        const sys = await getDefaultAlarmRingtone();
        setSystemRingtoneUri(sys.uri);
        setSystemRingtoneTitle(sys.title);
      })
      .catch(() => {});
  }, [visible]);

  const toggleDay = (day: number) => {
    setRepeatDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day];
    });
  };

  const toggleApp = (pkg: string) => {
    setSelectedApps((prev) =>
      prev.includes(pkg) ? prev.filter((p) => p !== pkg) : [...prev, pkg]
    );
  };

  const toggleCategory = (cat: string) => {
    const pkgs = PRESET_BLOCKED_APPS.filter((a) => a.category === cat).map((a) => a.packageId);
    const allSelected = pkgs.length > 0 && pkgs.every((p) => selectedApps.includes(p));
    setSelectedApps((prev) =>
      allSelected
        ? prev.filter((p) => !pkgs.includes(p))
        : Array.from(new Set([...prev, ...pkgs]))
    );
  };

  const buildRedemptionMission = (): MissionConfig => {
    const num = Math.max(5, parseInt(redemptionTarget, 10) || 25);
    switch (redemptionType) {
      case 'chair_dips':
        return { type: 'pose_exercise', exercise: 'chair_dips', target: num };
      case 'squats':
        return { type: 'pose_exercise', exercise: 'squats', target: num };
      case 'situps':
        return { type: 'pose_exercise', exercise: 'situps', target: num };
      case 'burpees':
        return { type: 'pose_exercise', exercise: 'burpees', target: num };
      case 'high_knees':
        return { type: 'pose_exercise', exercise: 'high_knees', target: num };
      case 'lunges':
        return { type: 'pose_exercise', exercise: 'lunges', target: num };
      case 'plank_seconds':
        return { type: 'pose_exercise', exercise: 'plank_seconds', target: num };
      case 'wall_sit_seconds':
        return { type: 'pose_exercise', exercise: 'wall_sit_seconds', target: num };
      case 'jumping_jacks':
        return { type: 'pose_exercise', exercise: 'jumping_jacks', target: num };
      case 'step_walk':
        return { type: 'step_walk', target_steps: num };
      case 'math_sprint':
        return { type: 'math_sprint', count: Math.min(20, num), difficulty: 'hard' };
      default:
        return { type: 'pose_exercise', exercise: 'pushups', target: num };
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const loser_rule: LoserRule =
        loserRuleType === 'smart_group_size'
          ? { type: 'smart_group_size' }
          : loserRuleType === 'fixed_bottom_n'
            ? { type: 'fixed_bottom_n', count: 2 }
            : loserRuleType === 'dnf_only'
              ? { type: 'dnf_only' }
              : { type: 'trailing_winner', grace_seconds: 60 };

      const redemptionMission = buildRedemptionMission();
      const punishments: PunishmentConfig[] = [];

      if (phoneLockdown) {
        punishments.push({
          type: 'phone_lockdown',
          duration_minutes: lockdownMins,
          allow_emergency_calls: true,
          redemption: redemptionMission,
        });
      }

      if (blockAppsEnabled && selectedApps.length > 0) {
        const duration_mode: BlockDurationMode =
          blockDuration === 'hours'
            ? { mode: 'hours', hours: 4 }
            : blockDuration === 'until_end_of_day'
              ? { mode: 'until_end_of_day' }
              : { mode: 'until_redemption' };

        punishments.push({
          type: 'app_block',
          apps: PRESET_BLOCKED_APPS.filter((a) => selectedApps.includes(a.packageId)).map((a) => ({
            display_name: a.displayName,
            android_package: a.packageId,
            ios_bundle_id: a.packageId,
            category: a.category,
          })),
          duration_mode,
          redemption: redemptionMission,
        });
      }

      if (wakeUpTax.trim()) {
        punishments.push({ type: 'wake_up_tax', amount_label: wakeUpTax.trim() });
      }
      if (coldShower) {
        punishments.push({ type: 'cold_shower_proof' });
      }
      if (earlyAlarm) {
        punishments.push({ type: 'extra_alarm_penalty', minutes_earlier: earlyAlarmMins });
      }
      if (publicRoast) {
        punishments.push({
          type: 'public_roast_message',
          message:
            lang === 'sr'
              ? 'Uspavao se jutros i izgubio WakeRace trku!'
              : 'Slept in this morning and lost the WakeRace!',
        });
      }
      if (shameBadge) {
        punishments.push({ type: 'shame_badge', title: 'Snoozer of the Day', duration_hours: 24 });
      }
      if (mandatorySelfie) {
        punishments.push({ type: 'mandatory_selfie' });
      }
      if (sabotage) {
        punishments.push({ type: 'tomorrow_sabotage', assigned_by: null, mission: null });
      }
      if (customDare.trim()) {
        punishments.push({ type: 'room_dare_debt', description: customDare.trim() });
      }
      if (!localSoloMode) {
        punishments.push({ type: 'points_penalty', elo_loss: 20, break_streak: true });
      }

      if (localSoloMode && onSaveLocalAlarm) {
        const localAlarm: SharedAlarm = {
          id: newUuid(),
          room_id: SOLO_ROOM_ID,
          title: title.trim() || 'WakeRace Solo Alarm',
          hour,
          minute,
          repeat_days: repeatDays,
          timezone_mode: 'local_time',
          enabled: true,
          sound,
          system_ringtone_uri: systemRingtoneUri,
          system_ringtone_title: systemRingtoneTitle,
          is_local_solo: true,
          fade_in_secs: 15,
          lock_window_minutes: Math.max(0, parseInt(lockMins, 10) || 0),
          race_timeout_minutes: Math.max(1, parseInt(timeoutMins, 10) || 15),
          wake_up_check_minutes: wakeUpCheck ? 5 : null,
          missions,
          loser_rule: { type: 'dnf_only' },
          punishments,
          created_at: new Date().toISOString(),
        };
        await scheduleAlarm(
          localAlarm.id,
          localAlarm.title,
          localAlarm.hour,
          localAlarm.minute,
          localAlarm.system_ringtone_uri,
          localAlarm.repeat_days
        ).catch(() => {});
        await onSaveLocalAlarm(localAlarm);
        onSaved();
        onClose();
        return;
      }

      if (!api) {
        throw new Error('Server connection required for room alarms');
      }

      const created = await api.createAlarm(roomId, {
        title: title.trim() || 'WakeRace Alarm',
        hour,
        minute,
        repeat_days: repeatDays,
        timezone_mode: 'local_time',
        sound,
        fade_in_secs: 15,
        lock_window_minutes: Math.max(0, parseInt(lockMins, 10) || 0),
        race_timeout_minutes: Math.max(1, parseInt(timeoutMins, 10) || 15),
        wake_up_check_minutes: wakeUpCheck ? 5 : null,
        missions,
        loser_rule,
        punishments,
      });
      await scheduleAlarm(
        created.id,
        created.title,
        created.hour,
        created.minute,
        systemRingtoneUri,
        repeatDays
      ).catch(() => {});
      onSaved();
      onClose();
    } catch (e: any) {
      setSaveError(
        e?.message ||
          (lang === 'sr'
            ? 'Greška pri čuvanju alarma — proveri internet vezu.'
            : 'Failed to save alarm — check connection and try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  const modalSafeStyle: any =
    Platform.OS === 'web'
      ? {
          paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)',
        }
      : {
          paddingTop: Math.max(
            insets.top,
            Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 14
          ),
          paddingBottom: Math.max(insets.bottom, 10),
        };

  const activeWebSound = ALARM_SOUND_OPTIONS.find((s) => s.id === sound);
  const appRows = chunkRows(PRESET_BLOCKED_APPS, 3);
  const redemptionRows = chunkRows(REDEMPTION_OPTIONS, 3);

  const loserRules = [
    {
      key: 'smart_group_size' as const,
      title: t.builder.loserSmart,
      sub: t.builder.loserSmartSub,
      icon: (active: boolean) => <Users size={16} color={active ? '#FFFFFF' : COLORS.mint} />,
    },
    {
      key: 'fixed_bottom_n' as const,
      title: t.builder.loserBottomN,
      sub: t.builder.loserBottomNSub,
      icon: (active: boolean) => <Layers size={16} color={active ? '#FFFFFF' : COLORS.primary} />,
    },
    {
      key: 'dnf_only' as const,
      title: t.builder.loserDnf,
      sub: t.builder.loserDnfSub,
      icon: (active: boolean) => <TimerOff size={16} color={active ? '#FFFFFF' : COLORS.amber} />,
    },
    {
      key: 'trailing_winner' as const,
      title: t.builder.loserTrailing,
      sub: t.builder.loserTrailingSub,
      icon: (active: boolean) => <Gauge size={16} color={active ? '#FFFFFF' : COLORS.violet} />,
    },
  ];

  const categoryPresets = [
    {
      key: 'Social',
      label: t.penalties.catSocial,
      icon: (active: boolean) => <MessageCircle size={16} color={active ? '#FFFFFF' : COLORS.primary} />,
    },
    {
      key: 'Video',
      label: t.penalties.catVideo,
      icon: (active: boolean) => <Play size={16} color={active ? '#FFFFFF' : COLORS.primary} />,
    },
    {
      key: 'AI',
      label: t.penalties.catAI,
      icon: (active: boolean) => <Sparkles size={16} color={active ? '#FFFFFF' : COLORS.primary} />,
    },
    {
      key: 'Browsers',
      label: t.penalties.catBrowsers,
      icon: (active: boolean) => <Globe size={16} color={active ? '#FFFFFF' : COLORS.primary} />,
    },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={[styles.screen, modalSafeStyle]}>
        <TopographicBackdrop />

        {/* Sticky Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerKicker}>WAKERACE</Text>
            <Text style={styles.headerTitle}>
              {localSoloMode ? t.builder.soloTitle : t.builder.title}
            </Text>
          </View>
          <SpringButton style={UI.pill} onPress={onClose} accessibilityLabel="Close alarm builder">
            <X size={18} color={COLORS.text} />
          </SpringButton>
        </View>

        <ScrollView
          contentContainerStyle={styles.body}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          {/* Card 1: Schedule */}
          <View style={UI.cardElevated}>
            <Text style={styles.sectionLabel}>{t.builder.scheduleSection}</Text>

            <TimeWheelPicker
              hour={hour}
              minute={minute}
              onChange={(h, m) => {
                setHour(h);
                setMinute(m);
                if (/^\d{2}:\d{2} Morning Alarm$/.test(title.trim())) {
                  setTitle(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} Morning Alarm`);
                }
              }}
            />

            <View style={styles.bedtimeStrip}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Moon size={12} color={COLORS.violet} />
                <Text style={styles.bedtimeLabel}>{t.builder.bedtimeTitle}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {computeOptimalBedtimes(hour, minute).map((b) => (
                  <View key={b.cycles} style={styles.bedtimePill}>
                    <Text style={styles.bedtimeTime}>{b.timeStr}</Text>
                    <Text style={styles.bedtimeDur}>({b.hoursLabel})</Text>
                  </View>
                ))}
              </View>
            </View>

            <Text style={styles.fieldLabel}>{t.builder.alarmTitle}</Text>
            <TextInput
              style={UI.input}
              value={title}
              onChangeText={setTitle}
              placeholder="07:00 Morning Alarm"
              placeholderTextColor={COLORS.textDim}
            />

            <Text style={styles.fieldLabel}>{t.builder.daysLabel}</Text>
            <WeekdayPicker selectedDays={repeatDays} onToggle={toggleDay} />
          </View>

          {/* Card 2: Mission Chain — Highlighted Core Spotlight */}
          <View style={[UI.cardElevated, styles.missionSpotlightCard]}>
            <MissionEditorList
              missions={missions}
              onChange={setMissions}
              title={t.builder.missionsTitle}
              subtitle={t.builder.missionsSpotlightSub}
              spotlightBadge={t.builder.missionsSpotlightBadge}
            />
          </View>

          {/* Card 3: Ringtone */}
          <View style={UI.cardElevated}>
            <Text style={styles.sectionLabel}>{t.builder.ringtoneSection}</Text>
            {Platform.OS !== 'web' ? (
              <View style={styles.ringtoneCardRow}>
                <View style={styles.ringtoneIconCircle}>
                  <Music size={18} color={COLORS.mint} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ringtoneName} numberOfLines={1}>
                    {systemRingtoneTitle || t.builder.defaultPhoneRingtone}
                  </Text>
                  <Text style={styles.ringtoneHint}>{t.builder.phoneRingtoneSub}</Text>
                </View>
                <SpringButton
                  style={[UI.secondaryBtn, { paddingVertical: 9, paddingHorizontal: 14 }]}
                  onPress={async () => {
                    const picked = await pickSystemRingtone(systemRingtoneUri);
                    if (picked) {
                      setSystemRingtoneUri(picked.uri);
                      setSystemRingtoneTitle(picked.title);
                      saveDefaultRingtone(picked).catch(() => {});
                    }
                  }}
                >
                  <Text style={UI.secondaryBtnText}>{t.builder.changeRingtoneBtn}</Text>
                </SpringButton>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <View style={styles.ringtoneCardRow}>
                  <View style={styles.ringtoneIconCircle}>
                    <Volume2 size={18} color={COLORS.mint} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ringtoneName}>
                      {lang === 'sr' ? activeWebSound?.labelSr : activeWebSound?.label}
                    </Text>
                    <Text style={styles.ringtoneHint}>{t.builder.webSoundLabel}</Text>
                  </View>
                  <SpringButton
                    style={UI.pill}
                    onPress={() => {
                      playToneBurst(sound);
                      setShowWebSounds((v) => !v);
                    }}
                  >
                    <Text style={{ color: COLORS.mint, fontSize: 12, fontWeight: '800' }}>
                      {showWebSounds ? '▲' : '▼'} {t.builder.changeRingtoneBtn}
                    </Text>
                  </SpringButton>
                </View>

                {showWebSounds && (
                  <View style={{ gap: 6 }}>
                    {ALARM_SOUND_OPTIONS.map((opt) => (
                      <SpringButton
                        key={opt.id}
                        style={[styles.selectRow, sound === opt.id && styles.selectRowActive]}
                        onPress={() => {
                          setSound(opt.id);
                          playToneBurst(opt.id);
                        }}
                      >
                        <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '700', flex: 1 }}>
                          {lang === 'sr' ? opt.labelSr : opt.label}
                        </Text>
                        {sound === opt.id && <Check size={15} color={COLORS.mint} />}
                      </SpringButton>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Card 4: Timing & Rules */}
          <View style={UI.cardElevated}>
            <Text style={styles.sectionLabel}>{t.builder.timingSection}</Text>
            <View style={styles.timingRow}>
              <View style={styles.timingTile}>
                <Text style={styles.timingLabel} numberOfLines={1}>
                  {t.builder.lockWindowShort}
                </Text>
                <TextInput
                  style={[UI.input, styles.timingInput]}
                  value={lockMins}
                  onChangeText={setLockMins}
                  keyboardType="numeric"
                  maxLength={3}
                />
              </View>

              <View style={styles.timingTile}>
                <Text style={styles.timingLabel} numberOfLines={1}>
                  {t.builder.deadlineShort}
                </Text>
                <TextInput
                  style={[UI.input, styles.timingInput]}
                  value={timeoutMins}
                  onChangeText={setTimeoutMins}
                  keyboardType="numeric"
                  maxLength={3}
                />
              </View>
            </View>

            <View style={styles.featureToggleCard}>
              <View style={[styles.toggleIconBox, { backgroundColor: COLORS.mintSoft, borderColor: 'rgba(22,156,107,0.28)' }]}>
                <Eye size={16} color={COLORS.mint} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.featureToggleTitle} numberOfLines={1}>
                  {t.builder.wakeCheckToggle}
                </Text>
                <Text style={styles.featureToggleSub}>{t.builder.wakeCheckSub}</Text>
              </View>
              <Switch
                value={wakeUpCheck}
                onValueChange={setWakeUpCheck}
                trackColor={{ false: '#D7D0C4', true: COLORS.mint }}
                thumbColor="#FFFFFF"
              />
            </View>

            {!localSoloMode && (
              <View style={{ gap: 8, marginTop: 14 }}>
                <Text style={styles.fieldLabelNoTop}>{t.builder.loserRuleTitle}</Text>
                {loserRules.map((rule) => {
                  const active = loserRuleType === rule.key;
                  return (
                    <SpringButton
                      key={rule.key}
                      style={[styles.ruleCard, active && styles.ruleCardActive]}
                      onPress={() => setLoserRuleType(rule.key)}
                    >
                      <View style={[styles.ruleIconBox, active && styles.ruleIconBoxActive]}>
                        {rule.icon(active)}
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.ruleTitle, active && { color: COLORS.text }]}
                          numberOfLines={1}
                        >
                          {rule.title}
                        </Text>
                        <Text style={styles.ruleSub} numberOfLines={1}>
                          {rule.sub}
                        </Text>
                      </View>
                      <View style={[styles.radioRing, active && styles.radioRingActive]}>
                        {active && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                      </View>
                    </SpringButton>
                  );
                })}
              </View>
            )}
          </View>

          {/* Card 5: Punishments — Clean Structured Layout */}
          <View style={UI.cardElevated}>
            <Text style={styles.sectionLabel}>{t.builder.punishmentsTitle}</Text>

            {/* Full Phone Lockdown Toggle */}
            <View style={[styles.featureToggleCard, styles.dangerToggleCard]}>
              <View style={[styles.toggleIconBox, { backgroundColor: COLORS.crimsonSoft, borderColor: 'rgba(220,53,69,0.28)' }]}>
                <Smartphone size={16} color={COLORS.crimson} />
              </View>
              <Text style={[styles.featureToggleTitle, { color: COLORS.crimson, flex: 1 }]}>
                {t.builder.phoneLockdownToggle}
              </Text>
              <Switch
                value={phoneLockdown}
                onValueChange={setPhoneLockdown}
                trackColor={{ false: '#D7D0C4', true: COLORS.crimson }}
                thumbColor="#FFFFFF"
              />
            </View>

            {phoneLockdown && (
              <View style={{ gap: 6, marginTop: 10 }}>
                <Text style={styles.fieldLabelNoTop}>{t.builder.phoneLockdownDur}</Text>
                <View style={styles.gridRow}>
                  {([30, 60, 120, 240] as const).map((m) => {
                    const active = lockdownMins === m;
                    return (
                      <SpringButton
                        key={m}
                        style={[styles.gridTile, active && styles.gridTileDanger]}
                        onPress={() => setLockdownMins(m)}
                      >
                        <Text style={[styles.gridTileText, active && { color: COLORS.crimson }]}>
                          {m < 60 ? `${m}m` : `${m / 60}h`}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Block Specific Apps Toggle */}
            <View style={[styles.featureToggleCard, { marginTop: 10 }]}>
              <View style={[styles.toggleIconBox, { backgroundColor: COLORS.primarySoft, borderColor: COLORS.borderStrong }]}>
                <Lock size={16} color={COLORS.primary} />
              </View>
              <Text style={[styles.featureToggleTitle, { flex: 1 }]}>
                {t.builder.blockAppsLabel}
              </Text>
              <Switch
                value={blockAppsEnabled}
                onValueChange={setBlockAppsEnabled}
                trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {blockAppsEnabled && (
              <View style={{ marginTop: 12 }}>
                {/* 4 Equal-Width Distinct Category Presets */}
                <Text style={styles.fieldLabelNoTop}>{t.penalties.categoryPresetsLabel}</Text>
                <View style={[styles.gridRow, { marginTop: 6 }]}>
                  {categoryPresets.map((cat) => {
                    const pkgs = PRESET_BLOCKED_APPS.filter((a) => a.category === cat.key).map(
                      (a) => a.packageId
                    );
                    const allIn = pkgs.length > 0 && pkgs.every((p) => selectedApps.includes(p));
                    return (
                      <SpringButton
                        key={cat.key}
                        style={[styles.presetCard, allIn && styles.presetCardActive]}
                        onPress={() => toggleCategory(cat.key)}
                      >
                        <View style={[styles.presetIconWrap, allIn && styles.presetIconWrapActive]}>
                          {cat.icon(allIn)}
                        </View>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          style={[styles.presetCardText, allIn && { color: '#FFFFFF' }]}
                        >
                          {cat.label}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>

                {/* Light Sunrise Orange Divider separating Presets from Specific Apps */}
                <View style={styles.orangeDividerRow}>
                  <View style={styles.orangeDividerLine} />
                  <Text style={styles.orangeDividerLabel}>{t.builder.specificAppsLabel}</Text>
                  <View style={styles.orangeDividerLine} />
                </View>

                {/* 3-Column Edge-to-Edge Individual Apps Grid */}
                <View style={{ gap: 8 }}>
                  {appRows.map((row, rIdx) => (
                    <View key={`app-row-${rIdx}`} style={styles.gridRow}>
                      {row.map((app) => {
                        const active = selectedApps.includes(app.packageId);
                        return (
                          <SpringButton
                            key={app.packageId}
                            style={[styles.appTile, active && styles.appTileActive]}
                            onPress={() => toggleApp(app.packageId)}
                          >
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[styles.appTileText, active && { color: COLORS.crimson }]}
                            >
                              {app.displayName}
                            </Text>
                          </SpringButton>
                        );
                      })}
                    </View>
                  ))}
                </View>

                {/* App Block Duration — 3 Equal-Width Full-Row Options */}
                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t.builder.durationLabel}</Text>
                <View style={styles.gridRow}>
                  {(
                    [
                      ['hours', t.builder.dur4h, Clock],
                      ['until_end_of_day', t.builder.durMidnight, Moon],
                      ['until_redemption', t.builder.durRedemption, RotateCcw],
                    ] as const
                  ).map(([k, lbl, IconComp]) => {
                    const active = blockDuration === k;
                    return (
                      <SpringButton
                        key={k}
                        style={[styles.durationTile, active && styles.durationTileActive]}
                        onPress={() => setBlockDuration(k)}
                      >
                        <IconComp size={14} color={active ? '#FFFFFF' : COLORS.textMuted} />
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          style={[styles.durationTileText, active && { color: '#FFFFFF' }]}
                        >
                          {lbl}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Redemption Exercise / Task — Clean 3×4 Edge-to-Edge Grid */}
            {(phoneLockdown || (blockAppsEnabled && selectedApps.length > 0)) && (
              <View style={styles.subCard}>
                <Text style={styles.fieldLabelNoTop}>{t.builder.redemptionTypeLabel}</Text>
                <View style={{ gap: 8, marginTop: 8 }}>
                  {redemptionRows.map((row, rIdx) => (
                    <View key={`red-row-${rIdx}`} style={styles.gridRow}>
                      {row.map((opt) => {
                        const active = redemptionType === opt.key;
                        return (
                          <SpringButton
                            key={opt.key}
                            style={[styles.gridTile, active && styles.gridTileActive]}
                            onPress={() => {
                              setRedemptionType(opt.key);
                              setRedemptionTarget(opt.defaultTarget);
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[styles.gridTileText, active && { color: '#FFFFFF' }]}
                            >
                              {lang === 'sr' ? opt.sr : opt.en}
                            </Text>
                          </SpringButton>
                        );
                      })}
                    </View>
                  ))}
                </View>

                <Text style={[styles.fieldLabel, { marginTop: 12 }]}>{t.builder.redemptionLabel}</Text>
                <TextInput
                  style={[UI.input, { backgroundColor: '#FFFFFF' }]}
                  value={redemptionTarget}
                  onChangeText={setRedemptionTarget}
                  keyboardType="numeric"
                />
              </View>
            )}

            <SpringButton
              style={styles.expandRow}
              onPress={() => setShowExtraPunishments((v) => !v)}
            >
              <Text style={styles.expandLabel}>{t.builder.morePunishments}</Text>
              {showExtraPunishments ? (
                <ChevronUp size={16} color={COLORS.mint} />
              ) : (
                <ChevronDown size={16} color={COLORS.textMuted} />
              )}
            </SpringButton>

            {showExtraPunishments && (
              <View style={{ gap: 6, marginTop: 8 }}>
                <Text style={styles.fieldLabelNoTop}>{t.builder.wakeUpTaxLabel}</Text>
                <TextInput
                  style={UI.input}
                  value={wakeUpTax}
                  onChangeText={setWakeUpTax}
                  placeholder={lang === 'sr' ? 'npr. 500 RSD / Kafa' : 'e.g. $5 / Buy coffee'}
                  placeholderTextColor={COLORS.textDim}
                />

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>{t.builder.coldShowerToggle}</Text>
                  <Switch
                    value={coldShower}
                    onValueChange={setColdShower}
                    trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                  />
                </View>
                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>{t.builder.earlyAlarmToggle}</Text>
                  <Switch
                    value={earlyAlarm}
                    onValueChange={setEarlyAlarm}
                    trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                  />
                </View>

                {earlyAlarm && (
                  <View style={styles.gridRow}>
                    {([15, 30, 60] as const).map((m) => {
                      const active = earlyAlarmMins === m;
                      return (
                        <SpringButton
                          key={m}
                          style={[styles.gridTile, active && styles.gridTileDanger]}
                          onPress={() => setEarlyAlarmMins(m)}
                        >
                          <Text style={[styles.gridTileText, active && { color: COLORS.crimson }]}>
                            -{m}m
                          </Text>
                        </SpringButton>
                      );
                    })}
                  </View>
                )}

                {!localSoloMode && (
                  <>
                    <View style={styles.toggleRow}>
                      <Text style={styles.toggleText}>{t.builder.publicRoastToggle}</Text>
                      <Switch
                        value={publicRoast}
                        onValueChange={setPublicRoast}
                        trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                      />
                    </View>
                    <View style={styles.toggleRow}>
                      <Text style={styles.toggleText}>{t.builder.shameBadgeToggle}</Text>
                      <Switch
                        value={shameBadge}
                        onValueChange={setShameBadge}
                        trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                      />
                    </View>
                    <View style={styles.toggleRow}>
                      <Text style={styles.toggleText}>{t.builder.selfieToggle}</Text>
                      <Switch
                        value={mandatorySelfie}
                        onValueChange={setMandatorySelfie}
                        trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                      />
                    </View>
                    <View style={styles.toggleRow}>
                      <Text style={styles.toggleText}>{t.builder.sabotageToggle}</Text>
                      <Switch
                        value={sabotage}
                        onValueChange={setSabotage}
                        trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
                thumbColor="#FFFFFF"
                      />
                    </View>

                    <Text style={styles.fieldLabel}>{t.builder.dareLabel}</Text>
                    <TextInput
                      style={UI.input}
                      value={customDare}
                      onChangeText={setCustomDare}
                      placeholder="e.g. Buy coffee for the winner"
                      placeholderTextColor={COLORS.textDim}
                    />
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Sticky Footer */}
        <View style={styles.footer}>
          {saveError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{saveError}</Text>
            </View>
          )}
          <SpringButton
            style={localSoloMode ? UI.mintBtn : UI.primaryBtn}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={localSoloMode ? UI.mintBtnText : UI.primaryBtnText}>
                {localSoloMode ? t.builder.saveSoloAlarm : t.builder.saveAlarm}
              </Text>
            )}
          </SpringButton>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerKicker: { color: COLORS.mint, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  headerTitle: { color: COLORS.text, fontSize: 20, fontWeight: '900' },
  missionSpotlightCard: {
    borderColor: 'rgba(240, 90, 55, 0.45)',
    borderWidth: 1.5,
    backgroundColor: '#FFFDFB',
    shadowColor: COLORS.primary,
    shadowOpacity: 0.1,
    shadowRadius: 14,
  },
  bedtimeStrip: {
    marginTop: 10,
    backgroundColor: COLORS.violetSoft,
    borderColor: 'rgba(217, 107, 39, 0.22)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
  },
  bedtimeLabel: { color: COLORS.violet, fontSize: 11, fontWeight: '800' },
  bedtimePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 9,
    paddingVertical: 5,
  },
  bedtimeTime: { color: COLORS.text, fontSize: 12, fontWeight: '900' },
  bedtimeDur: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  body: { padding: 16, gap: 14, paddingBottom: 28 },
  sectionLabel: { color: COLORS.text, fontSize: 15, fontWeight: '900', marginBottom: 10 },
  fieldLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  fieldLabelNoTop: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  ringtoneCardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ringtoneIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: 'rgba(22, 156, 107, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringtoneName: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  ringtoneHint: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  timingRow: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  timingTile: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  timingLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  timingInput: {
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '900',
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
  },
  featureToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dangerToggleCard: {
    marginTop: 0,
    backgroundColor: '#FFF7F8',
    borderColor: 'rgba(220, 53, 69, 0.22)',
  },
  toggleIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureToggleTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  featureToggleSub: { color: COLORS.textMuted, fontSize: 11, lineHeight: 15 },
  ruleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  ruleCardActive: {
    borderColor: COLORS.mint,
    backgroundColor: COLORS.mintSoft,
  },
  ruleIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleIconBoxActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.mint,
  },
  ruleTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  ruleSub: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  radioRing: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.borderElevated,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioRingActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.mint,
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 8,
  },
  selectRowActive: { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  toggleText: { color: COLORS.text, fontSize: 13, fontWeight: '700', flex: 1 },
  gridRow: { flexDirection: 'row', gap: 8, width: '100%' },
  presetCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderRadius: 14,
    backgroundColor: '#FFF8F4',
    borderWidth: 1.5,
    borderColor: 'rgba(240, 90, 55, 0.25)',
  },
  presetCardActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  presetIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetIconWrapActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  presetCardText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  orangeDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 12,
  },
  orangeDividerLine: {
    flex: 1,
    height: 1.5,
    borderRadius: 99,
    backgroundColor: 'rgba(240, 90, 55, 0.28)',
  },
  orangeDividerLabel: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  appTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  appTileActive: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: COLORS.crimson,
  },
  appTileText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  durationTile: {
    flex: 1,
    flexDirection: 'row',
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
  durationTileActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  durationTileText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  gridTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
  },
  gridTileActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  gridTileDanger: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: COLORS.crimson,
  },
  gridTileText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  subCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  expandLabel: { color: COLORS.textMuted, fontSize: 13, fontWeight: '800' },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  errorBanner: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: COLORS.crimson,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  errorText: { color: COLORS.crimson, fontSize: 12, fontWeight: '800' },
});
