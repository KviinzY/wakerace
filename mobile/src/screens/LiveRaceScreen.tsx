import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flag,
  PanelRightOpen,
  ShieldAlert,
  Trophy,
  X,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { triggerHaptic } from '../lib/nativeBlocker';
import {
  PhotoProofSubmission,
  RaceParticipantState,
  RaceSummary,
  SharedAlarm,
  UserProfile,
} from '../lib/types';
import { MissionDispatcher } from '../components/missions/MissionDispatcher';
import { FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  api: ApiClient;
  user: UserProfile;
  alarm: SharedAlarm;
  race: RaceSummary;
  offlineSolo?: boolean;
  onLocalComplete?: (elapsedMs: number) => Promise<void>;
  onLocalForfeit?: () => Promise<void>;
  onOnlineComplete?: (elapsedMs: number) => Promise<void>;
  pendingPeerProof: PhotoProofSubmission | null;
  onClearPeerProof: () => void;
  onFinishExit: () => void;
  onGoToPenalties: () => void;
}

function ordinalRank(rank: number): string {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export function LiveRaceScreen({
  api,
  user,
  alarm,
  race,
  offlineSolo = false,
  onLocalComplete,
  onLocalForfeit,
  onOnlineComplete,
  pendingPeerProof,
  onClearPeerProof,
  onFinishExit,
  onGoToPenalties,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const [stepIdx, setStepIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [finished, setFinished] = useState(false);
  const [localLost, setLocalLost] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [finishBanner, setFinishBanner] = useState<string | null>(null);

  const drawerSlide = useRef(new Animated.Value(330)).current;
  const knownFinishedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - new Date(race.started_at).getTime()) / 1000))
      );
    }, 1000);
    return () => clearInterval(id);
  }, [race.started_at]);

  useEffect(() => {
    Animated.spring(drawerSlide, {
      toValue: drawerOpen ? 0 : 330,
      useNativeDriver: Platform.OS !== 'web',
      friction: 9,
      tension: 65,
    }).start();
  }, [drawerOpen, drawerSlide]);

  useEffect(() => {
    for (const p of race.participants) {
      if (p.status === 'finished' && !knownFinishedRef.current.has(p.user_id)) {
        knownFinishedRef.current.add(p.user_id);
        const ord = ordinalRank(p.rank ?? knownFinishedRef.current.size);
        const secs = ((p.finish_elapsed_ms ?? 0) / 1000).toFixed(1);
        setFinishBanner(`⚡ ${p.username} — ${ord} (${secs}s)`);
        const timer = setTimeout(() => setFinishBanner(null), 2800);
        return () => clearTimeout(timer);
      }
    }
  }, [race.participants]);

  const sortedStandings = useMemo<RaceParticipantState[]>(() => {
    return [...race.participants].sort((a, b) => {
      const catA = a.status === 'finished' ? 0 : a.status === 'dnf' ? 2 : 1;
      const catB = b.status === 'finished' ? 0 : b.status === 'dnf' ? 2 : 1;
      if (catA !== catB) return catA - catB;
      if (catA === 0) return (a.rank ?? 99) - (b.rank ?? 99);
      const progA = a.current_step * 100 + a.step_progress_pct;
      const progB = b.current_step * 100 + b.step_progress_pct;
      return progB - progA;
    });
  }, [race.participants]);

  const finishedCount = race.participants.filter((p) => p.status === 'finished').length;
  const totalCount = race.participants.length;
  const loserQuota = totalCount <= 1 ? 0 : totalCount < 5 ? 1 : 2;
  const currentMission = alarm.missions[stepIdx]?.config;
  const raceClosed = !!race.finished_at || (offlineSolo && (finished || localLost));

  useEffect(() => {
    if (!offlineSolo || finished || localLost) return;
    const deadlineMs = new Date(race.deadline_at).getTime();
    const id = setInterval(() => {
      if (Date.now() >= deadlineMs) {
        setLocalLost(true);
        void onLocalForfeit?.();
      }
    }, 1500);
    return () => clearInterval(id);
  }, [offlineSolo, finished, localLost, race.deadline_at]);

  const handleStepComplete = async () => {
    triggerHaptic('success');
    if (stepIdx + 1 < alarm.missions.length) {
      const nextIdx = stepIdx + 1;
      setStepIdx(nextIdx);
      if (!offlineSolo) {
        api.reportProgress(race.id, nextIdx, 0).catch(() => {});
      }
    } else {
      setFinished(true);
      const elapsedMs = Math.max(
        500,
        Date.now() - new Date(race.started_at).getTime()
      );
      if (offlineSolo) {
        await onLocalComplete?.(elapsedMs);
      } else {
        await api.completeRace(race.id).catch(() => {});
        await onOnlineComplete?.(elapsedMs);
      }
    }
  };

  const handleForfeit = async () => {
    if (offlineSolo) {
      setLocalLost(true);
      await onLocalForfeit?.();
    } else {
      await api.forfeitRace(race.id).catch(() => {});
    }
  };

  const meParticipant = race.participants.find((p) => p.user_id === user.id);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <View style={styles.liveBadge}>
            <Zap size={13} color="#FFFFFF" />
            <Text style={styles.liveText}>{offlineSolo ? t.solo.soloChallenge : t.race.liveRace}</Text>
          </View>

          <View style={styles.clockPill}>
            <Clock size={13} color={COLORS.mint} />
            <Text style={styles.clockText}>{elapsedSec}s</Text>
          </View>

          {!offlineSolo && (
            <SpringButton
              style={styles.gridToggleBtn}
              onPress={() => setDrawerOpen(true)}
              accessibilityLabel="Open Live Standings"
            >
              <PanelRightOpen size={14} color={COLORS.mint} />
              <Text style={styles.gridToggleText}>
                {t.race.liveGridBtn} ({finishedCount}/{totalCount})
              </Text>
              <ChevronRight size={13} color={COLORS.mint} />
            </SpringButton>
          )}
        </View>

        {finishBanner && (
          <FadeSlideView style={styles.toastBanner}>
            <Text style={styles.toastText}>{finishBanner}</Text>
          </FadeSlideView>
        )}

        {!offlineSolo && (
          <SpringButton style={styles.miniStrip} onPress={() => setDrawerOpen(true)}>
            <Text style={styles.miniStripLabel}>
              {finishedCount}/{totalCount} {t.race.completedBadge}
            </Text>
            <View style={styles.miniDotsRow}>
              {sortedStandings.slice(0, 8).map((p) => (
                <View
                  key={p.user_id}
                  style={[
                    styles.miniDot,
                    p.status === 'finished'
                      ? { backgroundColor: COLORS.mint }
                      : p.status === 'dnf'
                        ? { backgroundColor: COLORS.crimson }
                        : { backgroundColor: COLORS.borderElevated },
                  ]}
                />
              ))}
            </View>
          </SpringButton>
        )}

        {pendingPeerProof && pendingPeerProof.user_id !== user.id && (
          <View style={[UI.cardElevated, { borderColor: COLORS.amber }]}>
            <Text style={{ color: COLORS.amber, fontWeight: '900', fontSize: 14 }}>
              {t.race.peerVoteTitle}: {pendingPeerProof.username}
            </Text>
            <Text style={{ color: COLORS.textMuted, fontSize: 12, marginTop: 2 }}>
              {pendingPeerProof.prompt}
            </Text>
            <Image
              source={{ uri: `data:image/jpeg;base64,${pendingPeerProof.image_base64}` }}
              style={styles.proofImg}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SpringButton
                style={[UI.mintBtn, { flex: 1 }]}
                onPress={async () => {
                  await api.votePhotoProof(race.id, pendingPeerProof.id, true);
                  onClearPeerProof();
                }}
              >
                <Text style={UI.mintBtnText}>{t.race.approve}</Text>
              </SpringButton>
              <SpringButton
                style={[UI.dangerBtn, { flex: 1 }]}
                onPress={async () => {
                  await api.votePhotoProof(race.id, pendingPeerProof.id, false);
                  onClearPeerProof();
                }}
              >
                <Text style={{ color: COLORS.crimson, fontWeight: '800' }}>{t.race.reject}</Text>
              </SpringButton>
            </View>
          </View>
        )}

        {!raceClosed ? (
          finished ? (
            <FadeSlideView
              style={[UI.cardElevated, { alignItems: 'center', gap: 12, paddingVertical: 28 }]}
            >
              <CheckCircle2 size={44} color={COLORS.mint} />
              <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: '900' }}>
                {t.race.completedBadge}
              </Text>
              <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center' }}>
                Tap {t.race.liveGridBtn} above to watch the remaining racers finish!
              </Text>
            </FadeSlideView>
          ) : currentMission ? (
            <FadeSlideView key={`step-${stepIdx}`} style={{ gap: 10 }}>
              <Text style={{ color: COLORS.mint, fontSize: 12, fontWeight: '800' }}>
                {t.race.missionOf} {stepIdx + 1} / {alarm.missions.length}
              </Text>
              <MissionDispatcher
                api={api}
                raceId={race.id}
                stepIndex={stepIdx}
                mission={currentMission}
                isSimulation={race.is_simulation}
                onProgress={(pct) => {
                  if (!offlineSolo) {
                    api.reportProgress(race.id, stepIdx, pct).catch(() => {});
                  }
                }}
                onComplete={handleStepComplete}
              />
              <SpringButton style={UI.dangerBtn} onPress={handleForfeit}>
                <Flag size={15} color={COLORS.crimson} />
                <Text style={{ color: COLORS.crimson, fontWeight: '800', fontSize: 13 }}>
                  {t.race.forfeitBtn}
                </Text>
              </SpringButton>
            </FadeSlideView>
          ) : null
        ) : (
          <FadeSlideView style={[UI.cardElevated, { gap: 12 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Trophy size={22} color={COLORS.amber} />
              <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: '900' }}>
                {t.race.resultsTitle}
              </Text>
            </View>

            {offlineSolo ? (
              <>
                <View
                  style={[
                    styles.resRow,
                    localLost
                      ? { borderColor: COLORS.crimson, backgroundColor: COLORS.crimsonSoft }
                      : { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {localLost ? (
                      <ShieldAlert size={16} color={COLORS.crimson} />
                    ) : (
                      <Award size={16} color={COLORS.mint} />
                    )}
                    <Text style={{ color: COLORS.text, fontWeight: '800' }}>
                      {user.display_name || user.username}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: localLost ? COLORS.crimson : COLORS.mint,
                      fontWeight: '900',
                      fontSize: 11,
                    }}
                  >
                    {localLost ? t.race.loserBadge : t.race.winnerBadge}
                  </Text>
                </View>
                <Text style={{ color: COLORS.textMuted, fontSize: 13 }}>
                  {localLost ? t.solo.soloForfeitSub : t.solo.soloVictorySub}
                </Text>
              </>
            ) : (
              sortedStandings.map((p, idx) => (
                <View
                  key={p.user_id}
                  style={[
                    styles.resRow,
                    p.is_loser
                      ? { borderColor: COLORS.crimson, backgroundColor: COLORS.crimsonSoft }
                      : { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {p.is_loser ? (
                      <ShieldAlert size={16} color={COLORS.crimson} />
                    ) : (
                      <Award size={16} color={COLORS.mint} />
                    )}
                    <Text style={{ color: COLORS.text, fontWeight: '800' }}>
                      {ordinalRank(idx + 1)} {p.username}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: p.is_loser ? COLORS.crimson : COLORS.mint,
                      fontWeight: '900',
                      fontSize: 11,
                    }}
                  >
                    {p.is_loser ? t.race.loserBadge : t.race.winnerBadge}
                  </Text>
                </View>
              ))
            )}

            {(meParticipant?.is_loser || localLost) && (
              <SpringButton style={UI.dangerBtn} onPress={onGoToPenalties}>
                <ShieldAlert size={16} color={COLORS.crimson} />
                <Text style={{ color: COLORS.crimson, fontWeight: '800' }}>
                  {t.race.viewPenalty}
                </Text>
              </SpringButton>
            )}
            <SpringButton style={UI.primaryBtn} onPress={onFinishExit}>
              <Text style={UI.primaryBtnText}>{t.race.backHome}</Text>
            </SpringButton>
          </FadeSlideView>
        )}
      </ScrollView>

      {drawerOpen && (
        <View style={styles.drawerBackdrop}>
          <Pressable
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            onPress={() => setDrawerOpen(false)}
          />
          <Animated.View
            style={[
              styles.drawerPanel,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                transform: [{ translateX: drawerSlide }],
              },
            ]}
          >
            <View style={styles.drawerHeader}>
              <View>
                <Text style={styles.drawerSub}>
                  {totalCount} {t.rooms.members} ·{' '}
                  {loserQuota === 1 ? t.home.ruleBottomOne : t.home.ruleBottomTwo}
                </Text>
                <Text style={styles.drawerTitle}>{t.race.squadStandings}</Text>
              </View>
              <SpringButton style={UI.pill} onPress={() => setDrawerOpen(false)}>
                <X size={16} color={COLORS.text} />
              </SpringButton>
            </View>

            <ScrollView contentContainerStyle={styles.drawerList}>
              {sortedStandings.map((p, idx) => {
                const isDone = p.status === 'finished';
                const isDnf = p.status === 'dnf';
                const inDanger = !isDone && loserQuota > 0 && idx >= totalCount - loserQuota;
                const pct = isDone
                  ? 100
                  : Math.round(
                      ((p.current_step + p.step_progress_pct / 100) / Math.max(1, p.total_steps)) *
                        100
                    );

                return (
                  <View
                    key={p.user_id}
                    style={[
                      styles.drawerRow,
                      isDone && styles.drawerRowDone,
                      (isDnf || inDanger) && styles.drawerRowDanger,
                    ]}
                  >
                    <View style={styles.drawerRowTop}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <View
                          style={[
                            styles.rankBadge,
                            isDone
                              ? { backgroundColor: COLORS.mint }
                              : isDnf || inDanger
                                ? { backgroundColor: COLORS.crimsonSoft }
                                : { backgroundColor: COLORS.surface },
                          ]}
                        >
                          <Text
                            style={{
                              color: isDone
                                ? '#FFFFFF'
                                : isDnf || inDanger
                                  ? COLORS.crimson
                                  : COLORS.textMuted,
                              fontSize: 10,
                              fontWeight: '900',
                            }}
                          >
                            {isDone ? ordinalRank(p.rank ?? idx + 1) : `#${idx + 1}`}
                          </Text>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={{ color: COLORS.text, fontWeight: '800', fontSize: 13, flex: 1 }}
                        >
                          {p.username} {p.user_id === user.id ? '(You)' : ''}
                        </Text>
                      </View>

                      {isDone ? (
                        <View style={styles.completedTag}>
                          <Text style={styles.completedTagText}>
                            {t.race.completedBadge} {((p.finish_elapsed_ms ?? 0) / 1000).toFixed(1)}s
                          </Text>
                        </View>
                      ) : isDnf ? (
                        <Text style={{ color: COLORS.crimson, fontWeight: '900', fontSize: 10 }}>
                          DNF
                        </Text>
                      ) : inDanger ? (
                        <Text style={{ color: COLORS.crimson, fontWeight: '900', fontSize: 10 }}>
                          {t.race.dangerZone}
                        </Text>
                      ) : (
                        <Text style={{ color: COLORS.textMuted, fontWeight: '800', fontSize: 11 }}>
                          {p.current_step}/{p.total_steps}
                        </Text>
                      )}
                    </View>

                    <View style={styles.miniTrack}>
                      <View
                        style={[
                          styles.miniFill,
                          {
                            width: `${pct}%`,
                            backgroundColor: isDone
                              ? COLORS.mint
                              : isDnf || inDanger
                                ? COLORS.crimson
                                : COLORS.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 12, paddingBottom: 44 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  clockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mintSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  clockText: { color: COLORS.mint, fontWeight: '900', fontSize: 12, fontVariant: ['tabular-nums'] },
  gridToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.glassElevated,
    borderColor: COLORS.border,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  gridToggleText: { color: COLORS.mint, fontWeight: '800', fontSize: 11 },
  toastBanner: {
    backgroundColor: COLORS.mint,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13, textAlign: 'center' },
  miniStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  miniStripLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800' },
  miniDotsRow: { flexDirection: 'row', gap: 5 },
  miniDot: { width: 9, height: 9, borderRadius: 99 },
  miniTrack: {
    height: 5,
    backgroundColor: COLORS.surface,
    borderRadius: 99,
    overflow: 'hidden',
  },
  miniFill: { height: '100%', borderRadius: 99 },
  proofImg: { width: '100%', height: 150, borderRadius: 12, marginVertical: 10 },
  resRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  drawerBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(23, 25, 30, 0.35)',
    alignItems: 'flex-end',
    zIndex: 50,
  },
  drawerPanel: {
    width: '84%',
    maxWidth: 330,
    height: '100%',
    backgroundColor: '#FAF7F2',
    borderLeftWidth: 1,
    borderLeftColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  drawerSub: { color: COLORS.mint, fontSize: 11, fontWeight: '800' },
  drawerTitle: { color: COLORS.text, fontSize: 17, fontWeight: '900' },
  drawerList: { gap: 8, paddingBottom: 30 },
  drawerRow: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 10,
    gap: 7,
  },
  drawerRowDone: {
    backgroundColor: COLORS.mintSoft,
    borderColor: COLORS.mint,
  },
  drawerRowDanger: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(255, 59, 107, 0.5)',
  },
  drawerRowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  rankBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    minWidth: 34,
    alignItems: 'center',
  },
  completedTag: {
    backgroundColor: COLORS.mint,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  completedTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
});
