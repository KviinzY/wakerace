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
import { Check, Music, Plus, Trash2, Volume2, X } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { ALARM_SOUND_OPTIONS, playToneBurst } from '../lib/alarmAudio';
import { formatMissionLabel } from '../lib/missionLabels';
import {
  getDefaultAlarmRingtone,
  pickSystemRingtone,
  PRESET_BLOCKED_APPS,
  scheduleAlarm,
} from '../lib/nativeBlocker';
import { SOLO_ROOM_ID } from '../lib/soloStore';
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
import { SpringButton } from './Motion';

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
  | 'squats'
  | 'plank_seconds'
  | 'jumping_jacks'
  | 'step_walk'
  | 'math_sprint';

const REDEMPTION_OPTIONS: { key: RedemptionPresetKey; defaultTarget: string; en: string; sr: string }[] = [
  { key: 'pushups', defaultTarget: '50', en: 'Push-ups', sr: 'Sklekovi' },
  { key: 'squats', defaultTarget: '60', en: 'Squats', sr: 'Čučnjevi' },
  { key: 'plank_seconds', defaultTarget: '90', en: 'Plank (s)', sr: 'Plank (s)' },
  { key: 'jumping_jacks', defaultTarget: '80', en: 'Jumping Jacks', sr: 'Jumping Jacks' },
  { key: 'step_walk', defaultTarget: '250', en: 'Steps Walk', sr: 'Koraci' },
  { key: 'math_sprint', defaultTarget: '10', en: 'Hard Math', sr: 'Teška Matematika' },
];

const MISSION_TEMPLATES: { key: string; make: () => MissionConfig }[] = [
  { key: 'pose_pushups', make: () => ({ type: 'pose_exercise', exercise: 'pushups', target: 10 }) },
  { key: 'pose_squats', make: () => ({ type: 'pose_exercise', exercise: 'squats', target: 15 }) },
  { key: 'pose_situps', make: () => ({ type: 'pose_exercise', exercise: 'situps', target: 15 }) },
  {
    key: 'pose_jumping_jacks',
    make: () => ({ type: 'pose_exercise', exercise: 'jumping_jacks', target: 20 }),
  },
  {
    key: 'pose_plank_seconds',
    make: () => ({ type: 'pose_exercise', exercise: 'plank_seconds', target: 30 }),
  },
  {
    key: 'photo_made_bed',
    make: () => ({ type: 'photo_proof', preset: 'made_bed', verification: 'ai_with_peer_fallback' }),
  },
  {
    key: 'photo_brush_teeth',
    make: () => ({
      type: 'photo_proof',
      preset: 'brush_teeth',
      verification: 'ai_with_peer_fallback',
    }),
  },
  {
    key: 'photo_glass_of_water',
    make: () => ({
      type: 'photo_proof',
      preset: 'glass_of_water',
      verification: 'ai_with_peer_fallback',
    }),
  },
  {
    key: 'photo_outside_sky',
    make: () => ({ type: 'photo_proof', preset: 'outside_sky', verification: 'peer_only' }),
  },
  {
    key: 'photo_custom',
    make: () => ({
      type: 'photo_proof',
      preset: 'custom',
      custom_prompt: 'Hold a spoon in the kitchen',
      verification: 'peer_only',
    }),
  },
  {
    key: 'audio_hairdryer_noise',
    make: () => ({ type: 'audio_challenge', mode: 'hairdryer_noise', duration_secs: 5 }),
  },
  {
    key: 'audio_clap_count',
    make: () => ({
      type: 'audio_challenge',
      mode: 'clap_count',
      duration_secs: 10,
      target_count: 8,
    }),
  },
  {
    key: 'light_sensor',
    make: () => ({ type: 'light_sensor', min_lux: 250, duration_secs: 10 }),
  },
  {
    key: 'barcode_scan',
    make: () => ({ type: 'barcode_scan', label: 'Toothpaste / Coffee' }),
  },
  {
    key: 'shake_phone',
    make: () => ({ type: 'shake_phone', target_shakes: 25, intensity: 'medium' }),
  },
  { key: 'step_walk', make: () => ({ type: 'step_walk', target_steps: 50 }) },
  { key: 'gps_move', make: () => ({ type: 'gps_move', min_meters: 40 }) },
  { key: 'math_sprint', make: () => ({ type: 'math_sprint', count: 3, difficulty: 'medium' }) },
  { key: 'memory_grid', make: () => ({ type: 'memory_grid', rounds: 2, grid_size: 3 }) },
  { key: 'typing_race', make: () => ({ type: 'typing_race', phrase_pack: 'savage_roast' }) },
  { key: 'stroop_reflex', make: () => ({ type: 'stroop_reflex', target_correct: 5 }) },
];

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
  const [hourStr, setHourStr] = useState('07');
  const [minuteStr, setMinuteStr] = useState('00');
  const [sound, setSound] = useState<AlarmSound>('apple_radar');
  const [systemRingtoneUri, setSystemRingtoneUri] = useState<string>('default');
  const [systemRingtoneTitle, setSystemRingtoneTitle] = useState<string>('Phone Default Alarm');
  const [lockMins, setLockMins] = useState('30');
  const [timeoutMins, setTimeoutMins] = useState('15');

  const [missions, setMissions] = useState<MissionStep[]>([
    { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
    {
      id: newUuid(),
      config: { type: 'photo_proof', preset: 'made_bed', verification: 'ai_with_peer_fallback' },
    },
  ]);
  const [showMissionPicker, setShowMissionPicker] = useState(false);

  const [loserRuleType, setLoserRuleType] = useState<
    'smart_group_size' | 'fixed_bottom_n' | 'dnf_only' | 'trailing_winner'
  >('smart_group_size');

  // Punishments state
  const [phoneLockdown, setPhoneLockdown] = useState(false);
  const [lockdownMins, setLockdownMins] = useState<30 | 60 | 120 | 240>(60);
  const [selectedApps, setSelectedApps] = useState<string[]>([
    'com.whatsapp',
    'com.instagram.android',
    'com.zhiliaoapp.musically',
  ]);
  const [blockDuration, setBlockDuration] = useState<
    'hours' | 'until_end_of_day' | 'until_redemption'
  >('until_redemption');
  const [redemptionType, setRedemptionType] = useState<RedemptionPresetKey>('pushups');
  const [redemptionTarget, setRedemptionTarget] = useState('50');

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
    getDefaultAlarmRingtone()
      .then((info) => {
        setSystemRingtoneUri((prev) => (prev && prev !== 'default' ? prev : info.uri));
        setSystemRingtoneTitle((prev) =>
          prev && prev !== 'Phone Default Alarm' ? prev : info.title
        );
      })
      .catch(() => {});
  }, [visible]);

  const toggleApp = (pkg: string) => {
    setSelectedApps((prev) =>
      prev.includes(pkg) ? prev.filter((p) => p !== pkg) : [...prev, pkg]
    );
  };

  const addMission = (cfg: MissionConfig) => {
    setMissions((prev) => [...prev, { id: newUuid(), config: cfg }]);
    setShowMissionPicker(false);
  };

  const buildRedemptionMission = (): MissionConfig => {
    const count = Math.max(1, parseInt(redemptionTarget, 10) || 50);
    if (redemptionType === 'step_walk') {
      return { type: 'step_walk', target_steps: count };
    }
    if (redemptionType === 'math_sprint') {
      return { type: 'math_sprint', count, difficulty: 'hard' };
    }
    return { type: 'pose_exercise', exercise: redemptionType, target: count };
  };

  const handleSave = async () => {
    if (missions.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const parsedH = parseInt(hourStr, 10);
      const parsedM = parseInt(minuteStr, 10);
      const hour = Number.isNaN(parsedH) ? 7 : Math.min(23, Math.max(0, parsedH));
      const minute = Number.isNaN(parsedM) ? 0 : Math.min(59, Math.max(0, parsedM));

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

      if (selectedApps.length > 0) {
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
          repeat_days: [0, 1, 2, 3, 4, 5, 6],
          timezone_mode: 'local_time',
          enabled: true,
          sound,
          system_ringtone_uri: systemRingtoneUri,
          system_ringtone_title: systemRingtoneTitle,
          is_local_solo: true,
          fade_in_secs: 15,
          lock_window_minutes: Math.max(0, parseInt(lockMins, 10) || 0),
          race_timeout_minutes: Math.max(1, parseInt(timeoutMins, 10) || 15),
          wake_up_check_minutes: null,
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
          localAlarm.system_ringtone_uri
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
        repeat_days: [0, 1, 2, 3, 4, 5, 6],
        timezone_mode: 'local_time',
        sound,
        fade_in_secs: 15,
        lock_window_minutes: Math.max(0, parseInt(lockMins, 10) || 0),
        race_timeout_minutes: Math.max(1, parseInt(timeoutMins, 10) || 15),
        wake_up_check_minutes: 5,
        missions,
        loser_rule,
        punishments,
      });
      await scheduleAlarm(
        created.id,
        created.title,
        created.hour,
        created.minute,
        systemRingtoneUri
      ).catch(() => {});
      onSaved();
      onClose();
    } catch (e: any) {
      setSaveError(
        e?.message ||
          (lang === 'sr'
            ? 'Greška pri čuvanju alarma — proveri internet vezu sa serverom.'
            : 'Failed to save alarm — check server connection and try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  const modalSafeStyle: any =
    Platform.OS === 'web'
      ? {
          paddingTop: 'max(env(safe-area-inset-top, 0px), 14px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)',
        }
      : {
          paddingTop: Math.max(
            insets.top,
            Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 14
          ),
          paddingBottom: Math.max(insets.bottom, 10),
        };

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={[styles.screen, modalSafeStyle]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {localSoloMode ? t.builder.soloTitle : t.builder.title}
          </Text>
          <SpringButton style={UI.pill} onPress={onClose}>
            <X size={18} color={COLORS.text} />
          </SpringButton>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.label}>{t.builder.alarmTitle}</Text>
          <TextInput style={UI.input} value={title} onChangeText={setTitle} />

          <Text style={styles.label}>{t.builder.timeLabel}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TextInput
              style={[UI.input, { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '900' }]}
              value={hourStr}
              onChangeText={setHourStr}
              keyboardType="numeric"
              maxLength={2}
            />
            <Text style={{ color: COLORS.text, fontSize: 26, alignSelf: 'center' }}>:</Text>
            <TextInput
              style={[UI.input, { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '900' }]}
              value={minuteStr}
              onChangeText={setMinuteStr}
              keyboardType="numeric"
              maxLength={2}
            />
          </View>

          <View
            style={[
              UI.cardElevated,
              { borderColor: 'rgba(46, 229, 181, 0.35)', gap: 8, marginTop: 4 },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Music size={16} color={COLORS.mint} />
              <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 13, flex: 1 }}>
                {t.builder.phoneRingtoneTitle}
              </Text>
            </View>
            <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>
              {t.builder.phoneRingtoneSub}
            </Text>
            <Text style={{ color: COLORS.mint, fontSize: 13, fontWeight: '900' }}>
              ♪ {systemRingtoneTitle || t.builder.defaultPhoneRingtone}
            </Text>
            <SpringButton
              style={[UI.secondaryBtn, { paddingVertical: 10 }]}
              onPress={async () => {
                const picked = await pickSystemRingtone(systemRingtoneUri);
                if (picked) {
                  setSystemRingtoneUri(picked.uri);
                  setSystemRingtoneTitle(picked.title);
                }
              }}
            >
              <Music size={14} color={COLORS.text} />
              <Text style={UI.secondaryBtnText}>{t.builder.pickRingtoneBtn}</Text>
            </SpringButton>
          </View>

          <Text style={styles.label}>{t.builder.soundLabel}</Text>
          <View style={styles.chipWrap}>
            {ALARM_SOUND_OPTIONS.map((opt) => (
              <SpringButton
                key={opt.id}
                style={[styles.chip, sound === opt.id && styles.chipActive]}
                onPress={() => {
                  setSound(opt.id);
                  playToneBurst(opt.id);
                }}
              >
                <Volume2 size={13} color={sound === opt.id ? '#FFFFFF' : COLORS.textMuted} />
                <Text style={[styles.chipText, sound === opt.id && { color: '#FFFFFF' }]}>
                  {lang === 'sr' ? opt.labelSr : opt.label}
                </Text>
              </SpringButton>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t.builder.lockWindow}</Text>
              <TextInput
                style={UI.input}
                value={lockMins}
                onChangeText={setLockMins}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t.builder.timeoutMins}</Text>
              <TextInput
                style={UI.input}
                value={timeoutMins}
                onChangeText={setTimeoutMins}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t.builder.missionsTitle}</Text>
            <SpringButton
              style={[UI.pill, { borderColor: COLORS.primary }]}
              onPress={() => setShowMissionPicker((v) => !v)}
            >
              <Text style={{ color: COLORS.primary, fontWeight: '800', fontSize: 12 }}>
                {t.builder.addMission}
              </Text>
            </SpringButton>
          </View>

          {showMissionPicker && (
            <View style={[UI.card, { gap: 6 }]}>
              {MISSION_TEMPLATES.map((tpl) => {
                const cfg = tpl.make();
                return (
                  <SpringButton
                    key={tpl.key}
                    style={styles.tplRow}
                    onPress={() => addMission(cfg)}
                  >
                    <Plus size={14} color={COLORS.mint} />
                    <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '600' }}>
                      {formatMissionLabel(cfg, t)}
                    </Text>
                  </SpringButton>
                );
              })}
            </View>
          )}

          {missions.map((m, idx) => (
            <View key={m.id} style={styles.missionRow}>
              <Text style={{ color: COLORS.text, flex: 1, fontWeight: '700', fontSize: 13 }}>
                {idx + 1}. {formatMissionLabel(m.config, t)}
              </Text>
              {missions.length > 1 && (
                <SpringButton
                  onPress={() => setMissions((prev) => prev.filter((x) => x.id !== m.id))}
                >
                  <Trash2 size={16} color={COLORS.crimson} />
                </SpringButton>
              )}
            </View>
          ))}

          {!localSoloMode && (
            <>
              <Text style={styles.sectionTitle}>{t.builder.loserRuleTitle}</Text>
              <View style={{ gap: 6 }}>
                {(
                  [
                    ['smart_group_size', t.builder.loserSmart],
                    ['fixed_bottom_n', t.builder.loserBottomN],
                    ['dnf_only', t.builder.loserDnf],
                    ['trailing_winner', t.builder.loserTrailing],
                  ] as const
                ).map(([k, lbl]) => (
                  <SpringButton
                    key={k}
                    style={[styles.radioRow, loserRuleType === k && styles.radioRowActive]}
                    onPress={() => setLoserRuleType(k)}
                  >
                    <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '700' }}>{lbl}</Text>
                    {loserRuleType === k && <Check size={16} color={COLORS.mint} />}
                  </SpringButton>
                ))}
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>{t.builder.punishmentsTitle}</Text>

          {/* Full Phone Lockdown Option */}
          <View style={styles.toggleRow}>
            <Text style={[styles.toggleText, { color: COLORS.crimson, fontWeight: '800' }]}>
              📵 {t.builder.phoneLockdownToggle}
            </Text>
            <Switch value={phoneLockdown} onValueChange={setPhoneLockdown} />
          </View>

          {phoneLockdown && (
            <>
              <Text style={styles.label}>{t.builder.phoneLockdownDur}</Text>
              <View style={styles.chipWrap}>
                {([30, 60, 120, 240] as const).map((m) => (
                  <SpringButton
                    key={m}
                    style={[styles.chip, lockdownMins === m && styles.chipDanger]}
                    onPress={() => setLockdownMins(m)}
                  >
                    <Text style={[styles.chipText, lockdownMins === m && { color: COLORS.crimson }]}>
                      {m < 60 ? `${m}m` : `${m / 60}h`}
                    </Text>
                  </SpringButton>
                ))}
              </View>
            </>
          )}

          <Text style={styles.label}>{t.builder.blockAppsLabel}</Text>
          <View style={styles.chipWrap}>
            {PRESET_BLOCKED_APPS.map((app) => {
              const active = selectedApps.includes(app.packageId);
              return (
                <SpringButton
                  key={app.packageId}
                  style={[styles.chip, active && styles.chipDanger]}
                  onPress={() => toggleApp(app.packageId)}
                >
                  <Text style={[styles.chipText, active && { color: COLORS.crimson }]}>
                    {app.displayName}
                  </Text>
                </SpringButton>
              );
            })}
          </View>

          <Text style={styles.label}>{t.builder.durationLabel}</Text>
          <View style={styles.chipWrap}>
            {(
              [
                ['hours', t.builder.dur4h],
                ['until_end_of_day', t.builder.durMidnight],
                ['until_redemption', t.builder.durRedemption],
              ] as const
            ).map(([k, lbl]) => (
              <SpringButton
                key={k}
                style={[styles.chip, blockDuration === k && styles.chipActive]}
                onPress={() => setBlockDuration(k)}
              >
                <Text style={[styles.chipText, blockDuration === k && { color: '#FFFFFF' }]}>
                  {lbl}
                </Text>
              </SpringButton>
            ))}
          </View>

          {/* Customizable Redemption Task Picker */}
          <Text style={styles.label}>{t.builder.redemptionTypeLabel}</Text>
          <View style={styles.chipWrap}>
            {REDEMPTION_OPTIONS.map((opt) => (
              <SpringButton
                key={opt.key}
                style={[styles.chip, redemptionType === opt.key && styles.chipActive]}
                onPress={() => {
                  setRedemptionType(opt.key);
                  setRedemptionTarget(opt.defaultTarget);
                }}
              >
                <Text
                  style={[styles.chipText, redemptionType === opt.key && { color: '#FFFFFF' }]}
                >
                  {lang === 'sr' ? opt.sr : opt.en}
                </Text>
              </SpringButton>
            ))}
          </View>

          <Text style={styles.label}>{t.builder.redemptionLabel}</Text>
          <TextInput
            style={UI.input}
            value={redemptionTarget}
            onChangeText={setRedemptionTarget}
            keyboardType="numeric"
          />

          <Text style={styles.label}>{t.builder.wakeUpTaxLabel}</Text>
          <TextInput
            style={UI.input}
            value={wakeUpTax}
            onChangeText={setWakeUpTax}
            placeholder={lang === 'sr' ? 'npr. 500 RSD / Kafa i burek pobedniku' : 'e.g. $5 / Buy coffee for the winner'}
            placeholderTextColor={COLORS.textDim}
          />

          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>🥶 {t.builder.coldShowerToggle}</Text>
            <Switch value={coldShower} onValueChange={setColdShower} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>⏰ {t.builder.earlyAlarmToggle}</Text>
            <Switch value={earlyAlarm} onValueChange={setEarlyAlarm} />
          </View>

          {earlyAlarm && (
            <View style={styles.chipWrap}>
              {([15, 30, 60] as const).map((m) => (
                <SpringButton
                  key={m}
                  style={[styles.chip, earlyAlarmMins === m && styles.chipDanger]}
                  onPress={() => setEarlyAlarmMins(m)}
                >
                  <Text
                    style={[styles.chipText, earlyAlarmMins === m && { color: COLORS.crimson }]}
                  >
                    -{m}m
                  </Text>
                </SpringButton>
              ))}
            </View>
          )}

          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>📢 {t.builder.publicRoastToggle}</Text>
            <Switch value={publicRoast} onValueChange={setPublicRoast} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{t.builder.shameBadgeToggle}</Text>
            <Switch value={shameBadge} onValueChange={setShameBadge} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{t.builder.selfieToggle}</Text>
            <Switch value={mandatorySelfie} onValueChange={setMandatorySelfie} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{t.builder.sabotageToggle}</Text>
            <Switch value={sabotage} onValueChange={setSabotage} />
          </View>

          <Text style={styles.label}>{t.builder.dareLabel}</Text>
          <TextInput
            style={UI.input}
            value={customDare}
            onChangeText={setCustomDare}
            placeholder="e.g. Buy coffee for the winner"
            placeholderTextColor={COLORS.textDim}
          />

          {saveError && (
            <View
              style={{
                backgroundColor: COLORS.crimsonSoft,
                borderColor: COLORS.crimson,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <Text style={{ color: COLORS.crimson, fontSize: 13, fontWeight: '800' }}>
                {saveError}
              </Text>
            </View>
          )}

          <SpringButton
            style={[UI.primaryBtn, { marginTop: 12 }]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={UI.primaryBtnText}>
                {localSoloMode ? t.builder.saveSoloAlarm : t.builder.saveAlarm}
              </Text>
            )}
          </SpringButton>
        </ScrollView>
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
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { color: COLORS.text, fontSize: 19, fontWeight: '900' },
  body: { padding: 18, gap: 12, paddingBottom: 50 },
  label: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginTop: 4 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: '900', marginTop: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipDanger: { backgroundColor: COLORS.crimsonSoft, borderColor: COLORS.crimson },
  chipText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  tplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  missionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.glassElevated,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  radioRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  radioRowActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  toggleText: { color: COLORS.text, fontSize: 13, fontWeight: '600', flex: 1 },
});
