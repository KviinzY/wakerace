import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Clock, RotateCcw, ShieldAlert, Swords, X, Zap } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { formatMissionLabel } from '../lib/missionLabels';
import { PRESET_BLOCKED_APPS } from '../lib/nativeBlocker';
import {
  FriendChallenge,
  FriendChallengeKind,
  FriendInfo,
  MissionStep,
  newUuid,
  PoseExerciseKind,
  PunishmentConfig,
} from '../lib/types';
import { TopographicBackdrop } from './TopographicBackdrop';
import { SpringButton } from './Motion';

interface Props {
  visible: boolean;
  api: ApiClient;
  friend: FriendInfo | null;
  counterTarget?: FriendChallenge | null;
  reverseTarget?: FriendChallenge | null;
  onClose: () => void;
  onSent: () => void;
}

const POSE_OPTIONS: { key: PoseExerciseKind; defaultTarget: number; labelKey: string }[] = [
  { key: 'pushups', defaultTarget: 15, labelKey: 'pose_pushups' },
  { key: 'chair_dips', defaultTarget: 15, labelKey: 'pose_chair_dips' },
  { key: 'squats', defaultTarget: 20, labelKey: 'pose_squats' },
  { key: 'situps', defaultTarget: 20, labelKey: 'pose_situps' },
  { key: 'jumping_jacks', defaultTarget: 30, labelKey: 'pose_jumping_jacks' },
  { key: 'plank_seconds', defaultTarget: 45, labelKey: 'pose_plank_seconds' },
  { key: 'high_knees', defaultTarget: 25, labelKey: 'pose_high_knees' },
  { key: 'lunges', defaultTarget: 16, labelKey: 'pose_lunges' },
  { key: 'burpees', defaultTarget: 10, labelKey: 'pose_burpees' },
  { key: 'wall_sit_seconds', defaultTarget: 45, labelKey: 'pose_wall_sit_seconds' },
];

export function SendFriendChallengeModal({
  visible,
  api,
  friend,
  counterTarget,
  reverseTarget,
  onClose,
  onSent,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const isCounter = !!counterTarget;
  const isReverse = !!reverseTarget;

  const [kind, setKind] = useState<FriendChallengeKind>('mandatory_daily');
  const [missionType, setMissionType] = useState<PoseExerciseKind | 'made_bed'>('pushups');
  const [targetCount, setTargetCount] = useState(15);
  const [penaltyType, setPenaltyType] = useState<'app_block' | 'phone_lockdown'>('app_block');
  const [penaltyMinutes, setPenaltyMinutes] = useState<number>(30);
  const [selectedPkgs, setSelectedPkgs] = useState<string[]>([
    PRESET_BLOCKED_APPS[0]?.packageId ?? 'com.instagram.android',
    PRESET_BLOCKED_APPS[1]?.packageId ?? 'com.zhiliaoapp.musically',
  ]);
  const [deadlineMins, setDeadlineMins] = useState(60);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErr(null);
    setBusy(false);
    if (reverseTarget) {
      setKind('uno_reverse');
      if (reverseTarget.mission.config.type === 'pose_exercise') {
        setMissionType(reverseTarget.mission.config.exercise);
        // Encourage +50% UNO reverse revenge!
        setTargetCount(Math.min(100, Math.round(reverseTarget.mission.config.target * 1.5)));
      } else {
        setMissionType('pushups');
        setTargetCount(20);
      }
      setPenaltyType('phone_lockdown');
      setPenaltyMinutes(30);
      setDeadlineMins(60);
      setNote('UNO REVERSE! Payback time!');
      return;
    }
    if (counterTarget) {
      setKind(counterTarget.kind);
      if (counterTarget.mission.config.type === 'pose_exercise') {
        setMissionType(counterTarget.mission.config.exercise);
        setTargetCount(counterTarget.mission.config.target);
      } else if (
        counterTarget.mission.config.type === 'photo_proof' &&
        counterTarget.mission.config.preset === 'made_bed'
      ) {
        setMissionType('made_bed');
      }
      setDeadlineMins(counterTarget.deadline_minutes);
      setNote('');
      return;
    }
    if (friend) {
      setKind(friend.mandatory_sent_today ? 'custom_offer' : 'mandatory_daily');
      setMissionType('pushups');
      setTargetCount(15);
      setPenaltyType('app_block');
      setPenaltyMinutes(30);
      setDeadlineMins(60);
      setNote('');
    }
  }, [visible, friend, counterTarget, reverseTarget]);

  const strictCap = kind === 'mandatory_daily' || kind === 'uno_reverse';
  const effectivePenaltyMinutes = strictCap ? Math.min(30, penaltyMinutes) : penaltyMinutes;

  const buildMission = (): MissionStep => {
    if (missionType === 'made_bed') {
      return {
        id: newUuid(),
        config: {
          type: 'photo_proof',
          preset: 'made_bed',
          verification: 'ai_with_peer_fallback',
        },
      };
    }
    return {
      id: newUuid(),
      config: {
        type: 'pose_exercise',
        exercise: missionType,
        target: Math.max(5, targetCount),
      },
    };
  };

  const buildPunishment = (): PunishmentConfig => {
    const redemption = { type: 'pose_exercise' as const, exercise: 'pushups' as const, target: 25 };
    if (penaltyType === 'phone_lockdown') {
      return {
        type: 'phone_lockdown',
        duration_minutes: effectivePenaltyMinutes,
        allow_emergency_calls: true,
        redemption,
      };
    }
    const apps = PRESET_BLOCKED_APPS.filter((a) => selectedPkgs.includes(a.packageId)).map((a) => ({
      display_name: a.displayName,
      android_package: a.packageId,
      ios_bundle_id: a.packageId,
      category: a.category,
    }));
    const finalApps =
      apps.length > 0
        ? apps
        : PRESET_BLOCKED_APPS.slice(0, 2).map((a) => ({
            display_name: a.displayName,
            android_package: a.packageId,
            ios_bundle_id: a.packageId,
            category: a.category,
          }));
    return {
      type: 'app_block',
      apps: finalApps,
      duration_mode:
        effectivePenaltyMinutes < 60
          ? { mode: 'minutes', minutes: effectivePenaltyMinutes }
          : { mode: 'hours', hours: Math.max(1, Math.round(effectivePenaltyMinutes / 60)) },
      redemption,
    };
  };

  const handleSubmit = async () => {
    setErr(null);
    setBusy(true);
    try {
      const mission = buildMission();
      const punishment = buildPunishment();
      if (counterTarget) {
        await api.respondFriendChallenge(counterTarget.id, 'counter', {
          mission,
          punishment,
          deadline_minutes: deadlineMins,
          note: note.trim() || null,
        });
      } else {
        const recipientId = reverseTarget
          ? reverseTarget.sender_id
          : friend?.user_id;
        if (!recipientId) {
          throw new Error('No recipient selected');
        }
        await api.createFriendChallenge({
          recipient_id: recipientId,
          kind,
          mission,
          punishment,
          deadline_minutes: deadlineMins,
          parent_challenge_id: reverseTarget?.id ?? null,
          note: note.trim() || null,
        });
      }
      onSent();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to send challenge');
    } finally {
      setBusy(false);
    }
  };

  const safeStyle: any =
    Platform.OS === 'web'
      ? {
          paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 14px)',
        }
      : {
          paddingTop: Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 14),
          paddingBottom: Math.max(insets.bottom, 14),
        };

  const targetName = reverseTarget
    ? reverseTarget.sender_name
    : counterTarget
      ? counterTarget.sender_name === friend?.display_name
        ? counterTarget.sender_name
        : counterTarget.recipient_name
      : friend?.display_name ?? '';

  const previewMission = buildMission();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, safeStyle]}>
        <TopographicBackdrop />
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {isReverse
                ? t.friends.unoReverseTitle
                : isCounter
                  ? t.friends.counterTitle
                  : t.friends.sendChallengeTitle}
            </Text>
            <Text style={styles.sub}>→ {targetName}</Text>
          </View>
          <SpringButton style={styles.closeBtn} onPress={onClose}>
            <X size={20} color={COLORS.text} />
          </SpringButton>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {!isCounter && !isReverse && friend && (
            <View style={UI.cardElevated}>
              <Text style={styles.secLabel}>{t.friends.challengeMode}</Text>
              <View style={styles.modeGrid}>
                <SpringButton
                  style={[
                    styles.modePill,
                    kind === 'mandatory_daily' && styles.modePillActiveMint,
                    friend.mandatory_sent_today && { opacity: 0.45 },
                  ]}
                  onPress={() => {
                    setKind('mandatory_daily');
                    if (penaltyMinutes > 30) setPenaltyMinutes(30);
                  }}
                >
                  <Zap size={14} color={kind === 'mandatory_daily' ? COLORS.mint : COLORS.textMuted} />
                  <Text style={styles.modeTitle}>{t.friends.kindMandatory}</Text>
                  <Text style={styles.modeSub}>
                    {friend.mandatory_sent_today ? t.friends.quotaUsed : t.friends.quotaMandatorySub}
                  </Text>
                </SpringButton>

                <SpringButton
                  style={[styles.modePill, kind === 'custom_offer' && styles.modePillActivePrimary]}
                  onPress={() => setKind('custom_offer')}
                >
                  <ShieldAlert
                    size={14}
                    color={kind === 'custom_offer' ? COLORS.primary : COLORS.textMuted}
                  />
                  <Text style={styles.modeTitle}>{t.friends.kindOffer}</Text>
                  <Text style={styles.modeSub}>
                    {Math.max(0, 5 - friend.offers_sent_today)}/5 {t.friends.leftToday}
                  </Text>
                </SpringButton>

                <SpringButton
                  style={[styles.modePill, kind === 'live_duel' && styles.modePillActiveAmber]}
                  onPress={() => setKind('live_duel')}
                >
                  <Swords size={14} color={kind === 'live_duel' ? COLORS.amber : COLORS.textMuted} />
                  <Text style={styles.modeTitle}>{t.friends.kindDuel}</Text>
                  <Text style={styles.modeSub}>{t.friends.duelSub}</Text>
                </SpringButton>
              </View>

              <View style={styles.activeHoursHint}>
                <Clock size={12} color={COLORS.mint} />
                <Text style={styles.activeHoursHintText}>
                  {t.friends.friendActiveHours}:{' '}
                  {String(friend.active_start_hour).padStart(2, '0')}:00–
                  {String(friend.active_end_hour).padStart(2, '0')}:00
                </Text>
              </View>
            </View>
          )}

          {isReverse && (
            <View style={[UI.cardElevated, { borderColor: 'rgba(124,92,255,0.55)', flexDirection: 'row', gap: 10, alignItems: 'center' }]}>
              <RotateCcw size={22} color={COLORS.violet} />
              <Text style={{ color: COLORS.text, fontSize: 12, flex: 1, lineHeight: 17 }}>
                {t.friends.unoReverseExplain}
              </Text>
            </View>
          )}

          {/* Exercise Picker */}
          <View style={UI.cardElevated}>
            <Text style={styles.secLabel}>{t.friends.pickMission}</Text>
            <View style={styles.chipWrap}>
              {POSE_OPTIONS.map((opt) => {
                const active = missionType === opt.key;
                return (
                  <SpringButton
                    key={opt.key}
                    style={[styles.optChip, active && styles.optChipActive]}
                    onPress={() => {
                      setMissionType(opt.key);
                      setTargetCount(opt.defaultTarget);
                    }}
                  >
                    <Text style={[styles.optChipTxt, active && { color: COLORS.mint }]}>
                      {(t.missions as any)[opt.labelKey]}
                    </Text>
                  </SpringButton>
                );
              })}
              <SpringButton
                style={[styles.optChip, missionType === 'made_bed' && styles.optChipActive]}
                onPress={() => setMissionType('made_bed')}
              >
                <Text style={[styles.optChipTxt, missionType === 'made_bed' && { color: COLORS.mint }]}>
                  {t.missions.photo_made_bed}
                </Text>
              </SpringButton>
            </View>

            {missionType !== 'made_bed' && (
              <View style={{ marginTop: 12, gap: 8 }}>
                <Text style={styles.subLabel}>
                  {t.friends.targetAmount}: {targetCount}
                  {missionType === 'plank_seconds' || missionType === 'wall_sit_seconds' ? 's' : 'x'}
                </Text>
                <View style={styles.chipWrap}>
                  {[10, 15, 20, 30, 45, 60].map((v) => (
                    <SpringButton
                      key={v}
                      style={[styles.numChip, targetCount === v && styles.optChipActive]}
                      onPress={() => setTargetCount(v)}
                    >
                      <Text style={[styles.optChipTxt, targetCount === v && { color: COLORS.mint }]}>
                        {v}
                        {missionType === 'plank_seconds' || missionType === 'wall_sit_seconds' ? 's' : ''}
                      </Text>
                    </SpringButton>
                  ))}
                </View>
              </View>
            )}

            <Text style={styles.previewText}>
              {formatMissionLabel(previewMission.config, t)}
            </Text>
          </View>

          {/* Punishment Picker */}
          <View style={UI.cardElevated}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.secLabel}>{t.friends.pickPunishment}</Text>
              {strictCap && (
                <View style={styles.capBadge}>
                  <Text style={styles.capBadgeTxt}>{t.friends.max30Cap}</Text>
                </View>
              )}
            </View>

            <View style={[styles.chipWrap, { marginTop: 8 }]}>
              <SpringButton
                style={[styles.optChip, penaltyType === 'app_block' && styles.optChipDanger]}
                onPress={() => setPenaltyType('app_block')}
              >
                <Text
                  style={[
                    styles.optChipTxt,
                    penaltyType === 'app_block' && { color: COLORS.crimson },
                  ]}
                >
                  🔒 {t.builder.blockAppsLabel}
                </Text>
              </SpringButton>
              <SpringButton
                style={[styles.optChip, penaltyType === 'phone_lockdown' && styles.optChipDanger]}
                onPress={() => setPenaltyType('phone_lockdown')}
              >
                <Text
                  style={[
                    styles.optChipTxt,
                    penaltyType === 'phone_lockdown' && { color: COLORS.crimson },
                  ]}
                >
                  📵 {t.builder.phoneLockdownToggle}
                </Text>
              </SpringButton>
            </View>

            {penaltyType === 'app_block' && (
              <View style={[styles.chipWrap, { marginTop: 10 }]}>
                {PRESET_BLOCKED_APPS.map((a) => {
                  const sel = selectedPkgs.includes(a.packageId);
                  return (
                    <SpringButton
                      key={a.packageId}
                      style={[styles.optChip, sel && styles.optChipActive]}
                      onPress={() =>
                        setSelectedPkgs((prev) =>
                          prev.includes(a.packageId)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== a.packageId)
                              : prev
                            : [...prev, a.packageId]
                        )
                      }
                    >
                      <Text style={[styles.optChipTxt, sel && { color: COLORS.mint }]}>
                        {a.displayName}
                      </Text>
                    </SpringButton>
                  );
                })}
              </View>
            )}

            <Text style={[styles.subLabel, { marginTop: 12 }]}>{t.friends.punishmentDuration}</Text>
            <View style={[styles.chipWrap, { marginTop: 6 }]}>
              {(strictCap ? [15, 30] : [15, 30, 60, 120]).map((mins) => (
                <SpringButton
                  key={mins}
                  style={[
                    styles.numChip,
                    effectivePenaltyMinutes === mins && styles.optChipDanger,
                  ]}
                  onPress={() => setPenaltyMinutes(mins)}
                >
                  <Text
                    style={[
                      styles.optChipTxt,
                      effectivePenaltyMinutes === mins && { color: COLORS.crimson },
                    ]}
                  >
                    {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                  </Text>
                </SpringButton>
              ))}
            </View>
          </View>

          {/* Deadline + Note */}
          <View style={UI.cardElevated}>
            <Text style={styles.secLabel}>{t.friends.deadlineWindow}</Text>
            <View style={[styles.chipWrap, { marginTop: 6 }]}>
              {[30, 60, 120, 180].map((m) => (
                <SpringButton
                  key={m}
                  style={[styles.numChip, deadlineMins === m && styles.optChipActive]}
                  onPress={() => setDeadlineMins(m)}
                >
                  <Text style={[styles.optChipTxt, deadlineMins === m && { color: COLORS.mint }]}>
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </Text>
                </SpringButton>
              ))}
            </View>

            <TextInput
              style={[UI.input, { marginTop: 12 }]}
              value={note}
              onChangeText={setNote}
              placeholder={t.friends.notePlaceholder}
              placeholderTextColor={COLORS.textDim}
              maxLength={80}
            />
          </View>

          {err && <Text style={styles.errText}>{err}</Text>}

          <SpringButton style={UI.mintBtn} disabled={busy} onPress={handleSubmit}>
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={UI.mintBtnText}>
                {isReverse
                  ? t.friends.sendReverseBtn
                  : isCounter
                    ? t.friends.sendCounterBtn
                    : t.friends.sendNowBtn}
              </Text>
            )}
          </SpringButton>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: { color: COLORS.text, fontSize: 19, fontWeight: '900' },
  sub: { color: COLORS.mint, fontSize: 12, fontWeight: '800', marginTop: 2 },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 18, gap: 14, paddingBottom: 40 },
  secLabel: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  subLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  modeGrid: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modePill: {
    flex: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    gap: 4,
  },
  modePillActiveMint: { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft },
  modePillActivePrimary: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  modePillActiveAmber: { borderColor: COLORS.amber, backgroundColor: COLORS.amberSoft },
  modeTitle: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  modeSub: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  activeHoursHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: COLORS.glass,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeHoursHintText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  optChip: {
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  numChip: {
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  optChipActive: { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft },
  optChipDanger: { borderColor: COLORS.crimson, backgroundColor: COLORS.crimsonSoft },
  optChipTxt: { color: COLORS.textMuted, fontSize: 12, fontWeight: '800' },
  previewText: { color: COLORS.mint, fontSize: 12, fontWeight: '800', marginTop: 10 },
  capBadge: {
    backgroundColor: COLORS.amberSoft,
    borderColor: 'rgba(255,181,71,0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  capBadgeTxt: { color: COLORS.amber, fontSize: 10, fontWeight: '800' },
  errText: { color: COLORS.crimson, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
