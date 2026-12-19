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
import {
  Clock,
  Globe,
  Lock,
  MessageCircle,
  Play,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react-native';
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

type FriendMissionOptionKey = PoseExerciseKind | 'made_bed' | 'brush_teeth';

const MISSION_OPTIONS: { key: FriendMissionOptionKey; defaultTarget: number; en: string; sr: string }[] = [
  { key: 'pushups', defaultTarget: 15, en: 'Push-ups', sr: 'Sklekovi' },
  { key: 'chair_dips', defaultTarget: 15, en: 'Chair Dips', sr: 'Propadanja' },
  { key: 'squats', defaultTarget: 20, en: 'Squats', sr: 'Čučnjevi' },
  { key: 'situps', defaultTarget: 20, en: 'Sit-ups', sr: 'Trbušnjaci' },
  { key: 'jumping_jacks', defaultTarget: 30, en: 'Jacks', sr: 'Jacks' },
  { key: 'plank_seconds', defaultTarget: 45, en: 'Plank (s)', sr: 'Plank (s)' },
  { key: 'high_knees', defaultTarget: 25, en: 'High Knees', sr: 'Kolena' },
  { key: 'lunges', defaultTarget: 16, en: 'Lunges', sr: 'Iskoraci' },
  { key: 'burpees', defaultTarget: 10, en: 'Burpees', sr: 'Burpees' },
  { key: 'wall_sit_seconds', defaultTarget: 45, en: 'Wall Sit (s)', sr: 'Zid (s)' },
  { key: 'made_bed', defaultTarget: 1, en: 'Made Bed', sr: 'Krevet' },
  { key: 'brush_teeth', defaultTarget: 1, en: 'Brush Teeth', sr: 'Pranje Zuba' },
];

function chunkRows<T>(items: T[], cols: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }
  return rows;
}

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
  const { t, lang } = useI18n();

  const isCounter = !!counterTarget;
  const isReverse = !!reverseTarget;

  const [kind, setKind] = useState<FriendChallengeKind>('mandatory_daily');
  const [missionType, setMissionType] = useState<FriendMissionOptionKey>('pushups');
  const [targetCount, setTargetCount] = useState(15);
  const [penaltyType, setPenaltyType] = useState<'app_block' | 'phone_lockdown'>('app_block');
  const [penaltyMinutes, setPenaltyMinutes] = useState<number>(30);
  const [selectedPkgs, setSelectedPkgs] = useState<string[]>([
    'com.instagram.android',
    'com.zhiliaoapp.musically',
    'com.whatsapp',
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
      } else if (counterTarget.mission.config.type === 'photo_proof') {
        setMissionType(counterTarget.mission.config.preset === 'brush_teeth' ? 'brush_teeth' : 'made_bed');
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
  const isPhotoMission = missionType === 'made_bed' || missionType === 'brush_teeth';

  const toggleCategory = (cat: string) => {
    const pkgs = PRESET_BLOCKED_APPS.filter((a) => a.category === cat).map((a) => a.packageId);
    const allIn = pkgs.length > 0 && pkgs.every((p) => selectedPkgs.includes(p));
    setSelectedPkgs((prev) => {
      if (allIn) {
        const remaining = prev.filter((p) => !pkgs.includes(p));
        return remaining.length > 0 ? remaining : prev;
      }
      return Array.from(new Set([...prev, ...pkgs]));
    });
  };

  const buildMission = (): MissionStep => {
    if (missionType === 'made_bed' || missionType === 'brush_teeth') {
      return {
        id: newUuid(),
        config: {
          type: 'photo_proof',
          preset: missionType,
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
        const recipientId = reverseTarget ? reverseTarget.sender_id : friend?.user_id;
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
  const missionRows = chunkRows(MISSION_OPTIONS, 3);
  const appRows = chunkRows(PRESET_BLOCKED_APPS, 3);
  const friendHoursOff = !!friend && friend.active_start_hour === 0 && friend.active_end_hour >= 24;

  const categoryPresets = [
    { key: 'Social', label: t.penalties.catSocial, Icon: MessageCircle },
    { key: 'Video', label: t.penalties.catVideo, Icon: Play },
    { key: 'AI', label: t.penalties.catAI, Icon: Sparkles },
    { key: 'Browsers', label: t.penalties.catBrowsers, Icon: Globe },
  ];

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
                  <Text style={styles.modeTitle} numberOfLines={1} adjustsFontSizeToFit>
                    {t.friends.kindMandatory}
                  </Text>
                  <Text style={styles.modeSub} numberOfLines={1}>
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
                  <Text style={styles.modeTitle} numberOfLines={1} adjustsFontSizeToFit>
                    {t.friends.kindOffer}
                  </Text>
                  <Text style={styles.modeSub} numberOfLines={1}>
                    {Math.max(0, 5 - friend.offers_sent_today)}/5 {t.friends.leftToday}
                  </Text>
                </SpringButton>

                <SpringButton
                  style={[styles.modePill, kind === 'live_duel' && styles.modePillActiveAmber]}
                  onPress={() => setKind('live_duel')}
                >
                  <Swords size={14} color={kind === 'live_duel' ? COLORS.amber : COLORS.textMuted} />
                  <Text style={styles.modeTitle} numberOfLines={1} adjustsFontSizeToFit>
                    {t.friends.kindDuel}
                  </Text>
                  <Text style={styles.modeSub} numberOfLines={1}>
                    {t.friends.duelSub}
                  </Text>
                </SpringButton>
              </View>

              <View style={styles.activeHoursHint}>
                <Clock size={12} color={COLORS.mint} />
                <Text style={styles.activeHoursHintText}>
                  {t.friends.friendActiveHours}:{' '}
                  {friendHoursOff
                    ? t.settings.activeHoursOffLabel
                    : `${String(friend.active_start_hour).padStart(2, '0')}:00–${String(friend.active_end_hour).padStart(2, '0')}:00`}
                </Text>
              </View>
            </View>
          )}

          {isReverse && (
            <View
              style={[
                UI.cardElevated,
                { borderColor: COLORS.borderStrong, flexDirection: 'row', gap: 10, alignItems: 'center' },
              ]}
            >
              <RotateCcw size={22} color={COLORS.violet} />
              <Text style={{ color: COLORS.text, fontSize: 12, flex: 1, lineHeight: 17 }}>
                {t.friends.unoReverseExplain}
              </Text>
            </View>
          )}

          {/* Exercise Picker — 3x4 Responsive Grid */}
          <View style={UI.cardElevated}>
            <Text style={styles.secLabel}>{t.friends.pickMission}</Text>
            <View style={{ gap: 8, marginTop: 10 }}>
              {missionRows.map((row, rIdx) => (
                <View key={`m-row-${rIdx}`} style={styles.gridRow}>
                  {row.map((opt) => {
                    const active = missionType === opt.key;
                    return (
                      <SpringButton
                        key={opt.key}
                        style={[styles.gridTile, active && styles.gridTileActive]}
                        onPress={() => {
                          setMissionType(opt.key);
                          setTargetCount(opt.defaultTarget);
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          style={[styles.gridTileTxt, active && { color: '#FFFFFF' }]}
                        >
                          {lang === 'sr' ? opt.sr : opt.en}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>
              ))}
            </View>

            {!isPhotoMission && (
              <View style={{ marginTop: 12, gap: 6 }}>
                <Text style={styles.subLabel}>
                  {t.friends.targetAmount}: {targetCount}
                  {missionType === 'plank_seconds' || missionType === 'wall_sit_seconds' ? 's' : 'x'}
                </Text>
                <View style={styles.gridRow}>
                  {[10, 15, 20, 30, 45, 60].map((v) => {
                    const active = targetCount === v;
                    return (
                      <SpringButton
                        key={v}
                        style={[styles.gridTile, active && styles.gridTileMint]}
                        onPress={() => setTargetCount(v)}
                      >
                        <Text style={[styles.gridTileTxt, active && { color: COLORS.mint }]}>
                          {v}
                          {missionType === 'plank_seconds' || missionType === 'wall_sit_seconds' ? 's' : ''}
                        </Text>
                      </SpringButton>
                    );
                  })}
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

            <View style={[styles.gridRow, { marginTop: 10 }]}>
              <SpringButton
                style={[styles.penaltyModeTile, penaltyType === 'app_block' && styles.gridTileDanger]}
                onPress={() => setPenaltyType('app_block')}
              >
                <Lock size={14} color={penaltyType === 'app_block' ? COLORS.crimson : COLORS.textMuted} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.gridTileTxt, penaltyType === 'app_block' && { color: COLORS.crimson }]}
                >
                  {t.builder.blockAppsLabel}
                </Text>
              </SpringButton>
              <SpringButton
                style={[styles.penaltyModeTile, penaltyType === 'phone_lockdown' && styles.gridTileDanger]}
                onPress={() => setPenaltyType('phone_lockdown')}
              >
                <Smartphone
                  size={14}
                  color={penaltyType === 'phone_lockdown' ? COLORS.crimson : COLORS.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.gridTileTxt, penaltyType === 'phone_lockdown' && { color: COLORS.crimson }]}
                >
                  {t.builder.phoneLockdownToggle}
                </Text>
              </SpringButton>
            </View>

            {penaltyType === 'app_block' && (
              <View style={{ marginTop: 12 }}>
                <View style={styles.gridRow}>
                  {categoryPresets.map(({ key, label, Icon }) => {
                    const pkgs = PRESET_BLOCKED_APPS.filter((a) => a.category === key).map(
                      (a) => a.packageId
                    );
                    const allIn = pkgs.length > 0 && pkgs.every((p) => selectedPkgs.includes(p));
                    return (
                      <SpringButton
                        key={key}
                        style={[styles.presetCard, allIn && styles.presetCardActive]}
                        onPress={() => toggleCategory(key)}
                      >
                        <Icon size={14} color={allIn ? '#FFFFFF' : COLORS.primary} />
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          style={[styles.presetCardTxt, allIn && { color: '#FFFFFF' }]}
                        >
                          {label}
                        </Text>
                      </SpringButton>
                    );
                  })}
                </View>

                <View style={styles.orangeDividerRow}>
                  <View style={styles.orangeDividerLine} />
                  <Text style={styles.orangeDividerLabel}>{t.builder.specificAppsLabel}</Text>
                  <View style={styles.orangeDividerLine} />
                </View>

                <View style={{ gap: 8 }}>
                  {appRows.map((row, rIdx) => (
                    <View key={`f-app-row-${rIdx}`} style={styles.gridRow}>
                      {row.map((a) => {
                        const sel = selectedPkgs.includes(a.packageId);
                        return (
                          <SpringButton
                            key={a.packageId}
                            style={[styles.gridTile, sel && styles.gridTileDanger]}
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
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[styles.gridTileTxt, sel && { color: COLORS.crimson }]}
                            >
                              {a.displayName}
                            </Text>
                          </SpringButton>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>
            )}

            <Text style={[styles.subLabel, { marginTop: 12 }]}>{t.friends.punishmentDuration}</Text>
            <View style={[styles.gridRow, { marginTop: 6 }]}>
              {(strictCap ? [15, 30] : [15, 30, 60, 120]).map((mins) => {
                const active = effectivePenaltyMinutes === mins;
                return (
                  <SpringButton
                    key={mins}
                    style={[styles.gridTile, active && styles.gridTileDanger]}
                    onPress={() => setPenaltyMinutes(mins)}
                  >
                    <Text style={[styles.gridTileTxt, active && { color: COLORS.crimson }]}>
                      {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                    </Text>
                  </SpringButton>
                );
              })}
            </View>
          </View>

          {/* Deadline + Note */}
          <View style={UI.cardElevated}>
            <Text style={styles.secLabel}>{t.friends.deadlineWindow}</Text>
            <View style={[styles.gridRow, { marginTop: 8 }]}>
              {[30, 60, 120, 180].map((m) => {
                const active = deadlineMins === m;
                return (
                  <SpringButton
                    key={m}
                    style={[styles.gridTile, active && styles.gridTileActive]}
                    onPress={() => setDeadlineMins(m)}
                  >
                    <Text style={[styles.gridTileTxt, active && { color: '#FFFFFF' }]}>
                      {m >= 60 ? `${m / 60}h` : `${m}m`}
                    </Text>
                  </SpringButton>
                );
              })}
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
  gridRow: { flexDirection: 'row', gap: 8, width: '100%' },
  gridTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  penaltyModeTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  gridTileActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  gridTileMint: { backgroundColor: COLORS.mintSoft, borderColor: COLORS.mint },
  gridTileDanger: { backgroundColor: COLORS.crimsonSoft, borderColor: COLORS.crimson },
  gridTileTxt: { color: COLORS.textMuted, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  presetCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: '#FFF8F4',
    borderWidth: 1.5,
    borderColor: 'rgba(240, 90, 55, 0.25)',
  },
  presetCardActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  presetCardTxt: { color: COLORS.text, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  orangeDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 10,
  },
  orangeDividerLine: {
    flex: 1,
    height: 1.5,
    borderRadius: 99,
    backgroundColor: 'rgba(240, 90, 55, 0.28)',
  },
  orangeDividerLabel: { color: COLORS.primary, fontSize: 11, fontWeight: '800' },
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
