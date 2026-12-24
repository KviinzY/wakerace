import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AlarmClock,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Flame,
  Minus,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { NextAlarmOccurrence } from '../lib/alarmTime';
import { formatMissionLabel, formatPunishmentSummary } from '../lib/missionLabels';
import { DayGrade } from '../lib/recapStore';
import { ActivePunishment, FriendChallenge, RoomSummary, UserProfile } from '../lib/types';
import { AnimatedNumberPop, FadeSlideView, SpringButton } from '../components/Motion';
import { formatRemainingMs } from './FriendsScreen';

interface Props {
  user: UserProfile;
  rooms: RoomSummary[];
  activePunishments: ActivePunishment[];
  soloAlarmCount?: number;
  todayGrade?: DayGrade;
  todayReps?: number;
  unlockedBadgesCount?: number;
  questsDoneCount?: number;
  rankLabel?: string;
  nextAlarm?: NextAlarmOccurrence | null;
  pendingFriendsCount?: number;
  urgentChallenges?: FriendChallenge[];
  simulating: boolean;
  onCreateParty: () => Promise<void>;
  onJoinParty: (code: string) => Promise<void>;
  onSimulateRace: (botCount: number) => void;
  onOpenRooms: () => void;
  onOpenRoom: (roomId: string) => void;
  onOpenPunishments: () => void;
  onOpenSoloAlarms?: () => void;
  onOpenQuickChallenge?: () => void;
  onOpenRecap?: () => void;
  onOpenFriends?: (openDares?: boolean) => void;
  onStartFriendChallenge?: (challenge: FriendChallenge) => void;
}

export function HomeScreen({
  user,
  rooms,
  activePunishments,
  soloAlarmCount = 0,
  todayGrade = 'C',
  todayReps = 0,
  unlockedBadgesCount = 0,
  questsDoneCount = 0,
  rankLabel = 'Bronze Lv.1',
  nextAlarm = null,
  pendingFriendsCount = 0,
  urgentChallenges = [],
  simulating,
  onCreateParty,
  onJoinParty,
  onSimulateRace,
  onOpenRooms,
  onOpenRoom,
  onOpenPunishments,
  onOpenSoloAlarms,
  onOpenQuickChallenge,
  onOpenRecap,
  onOpenFriends,
  onStartFriendChallenge,
}: Props) {
  const { t } = useI18n();
  const [lobbyPlayers, setLobbyPlayers] = useState(4);
  const [partyCode, setPartyCode] = useState('');
  const [partyBusy, setPartyBusy] = useState(false);
  const [partyErr, setPartyErr] = useState<string | null>(null);
  const [showPractice, setShowPractice] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const primaryUrgent = urgentChallenges[0] ?? null;
  const hasUrgentTimer = urgentChallenges.some((c) => c.status === 'active' && !!c.expires_at);
  useEffect(() => {
    if (!hasUrgentTimer) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasUrgentTimer]);

  const isTwoLosers = lobbyPlayers >= 5;
  const completedMod = (user.completed_challenges ?? 0) % 10;

  const handleOpenParty = async () => {
    setPartyErr(null);
    setPartyBusy(true);
    try {
      await onCreateParty();
    } catch (e: any) {
      setPartyErr(e?.message || 'Failed to open party');
    } finally {
      setPartyBusy(false);
    }
  };

  const handleJoin = async () => {
    setPartyErr(null);
    setPartyBusy(true);
    try {
      await onJoinParty(partyCode);
      setPartyCode('');
    } catch (e: any) {
      setPartyErr(e?.message || 'Invalid party code');
    } finally {
      setPartyBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Clean Aligned Header */}
      <FadeSlideView style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sub}>{t.home.greeting}</Text>
          <Text style={styles.name}>{user.display_name}</Text>
        </View>
        <View style={styles.eloPill}>
          <Zap size={14} color={COLORS.mint} />
          <Text style={styles.eloText}>{user.elo} ELO</Text>
        </View>
      </FadeSlideView>

      {/* Next Alarm Countdown Pill */}
      <FadeSlideView delay={25} style={styles.nextAlarmPill}>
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
        <FadeSlideView delay={40}>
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

      {primaryUrgent ? (
        <FadeSlideView delay={50}>
          <View
            style={[
              styles.urgentDareCard,
              primaryUrgent.status === 'active' &&
                (primaryUrgent.kind === 'mandatory_daily' || primaryUrgent.kind === 'uno_reverse') &&
                styles.urgentDareCardCritical,
            ]}
          >
            <View style={styles.urgentHeaderRow}>
              <View
                style={[
                  styles.urgentPill,
                  primaryUrgent.status === 'active' &&
                    (primaryUrgent.kind === 'mandatory_daily' || primaryUrgent.kind === 'uno_reverse') && {
                      backgroundColor: COLORS.crimson,
                    },
                ]}
              >
                <Flame size={11} color="#FFFFFF" />
                <Text style={styles.urgentPillTxt}>
                  {primaryUrgent.status === 'active' &&
                  (primaryUrgent.kind === 'mandatory_daily' || primaryUrgent.kind === 'uno_reverse')
                    ? t.friends.urgentDareBannerBadge
                    : t.friends.urgentDuelBannerBadge}
                </Text>
              </View>
              {primaryUrgent.status === 'active' && primaryUrgent.expires_at && (
                <View style={styles.urgentTimerBadge}>
                  <Clock size={11} color={COLORS.crimson} />
                  <Text style={styles.urgentTimerTxt}>
                    {formatRemainingMs(primaryUrgent.expires_at, nowMs)} {t.friends.timeLeftShort}
                  </Text>
                </View>
              )}
            </View>

            <Text style={styles.urgentTitle}>
              {primaryUrgent.sender_name} → {formatMissionLabel(primaryUrgent.mission.config, t)}
            </Text>
            <Text style={styles.urgentSub}>
              {formatPunishmentSummary(primaryUrgent.punishment, t)}
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              {primaryUrgent.status === 'active' && onStartFriendChallenge ? (
                <SpringButton
                  style={[
                    UI.primaryBtn,
                    {
                      flex: 1,
                      paddingVertical: 11,
                      backgroundColor: COLORS.crimson,
                      shadowColor: COLORS.crimson,
                    },
                  ]}
                  onPress={() => onStartFriendChallenge(primaryUrgent)}
                >
                  <Play size={15} color="#FFFFFF" />
                  <Text style={[UI.primaryBtnText, { fontSize: 13 }]}>
                    {t.friends.startChallengeNow}
                  </Text>
                </SpringButton>
              ) : (
                onOpenFriends && (
                  <SpringButton
                    style={[UI.primaryBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={() => onOpenFriends(true)}
                  >
                    <Swords size={15} color="#FFFFFF" />
                    <Text style={[UI.primaryBtnText, { fontSize: 13 }]}>
                      {t.friends.openDaresBtn} ({urgentChallenges.length})
                    </Text>
                  </SpringButton>
                )
              )}
              {primaryUrgent.status === 'active' && onOpenFriends && (
                <SpringButton
                  style={[UI.secondaryBtn, { paddingVertical: 11, paddingHorizontal: 13 }]}
                  onPress={() => onOpenFriends(true)}
                >
                  <Text style={[UI.secondaryBtnText, { fontSize: 12 }]}>
                    {t.friends.tabChallenges}
                    {urgentChallenges.length > 1 ? ` (${urgentChallenges.length})` : ''}
                  </Text>
                </SpringButton>
              )}
            </View>
          </View>
        </FadeSlideView>
      ) : (
        pendingFriendsCount > 0 &&
        onOpenFriends && (
          <FadeSlideView delay={50}>
            <SpringButton
              style={[
                UI.cardElevated,
                {
                  borderColor: 'rgba(240, 90, 55, 0.45)',
                  backgroundColor: '#FFF7F3',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                },
              ]}
              onPress={() => onOpenFriends(false)}
            >
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: COLORS.primarySoft, borderColor: COLORS.borderStrong },
                ]}
              >
                <Swords size={18} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>
                  {t.friends.pendingBannerTitle} ({pendingFriendsCount})
                </Text>
                <Text style={styles.cardSub}>{t.friends.pendingBannerSub}</Text>
              </View>
              <ChevronRight size={18} color={COLORS.primary} />
            </SpringButton>
          </FadeSlideView>
        )
      )}

      {/* Aligned 3-Card Stats Strip */}
      <FadeSlideView delay={60} style={styles.statsGrid}>
        <View style={[UI.card, styles.statBox]}>
          <Flame size={18} color={COLORS.amber} />
          <Text style={styles.statNum}>{user.streak}</Text>
          <Text style={styles.statLbl}>{t.home.statsStreak}</Text>
        </View>
        <View style={[UI.card, styles.statBox]}>
          <Trophy size={18} color={COLORS.mint} />
          <Text style={styles.statNum}>{user.wins}</Text>
          <Text style={styles.statLbl}>{t.home.statsWins}</Text>
        </View>
        <View style={[UI.card, styles.statBox]}>
          <Sparkles size={18} color={COLORS.violet} />
          <Text style={styles.statNum}>{user.vacation_passes}</Text>
          <Text style={styles.statLbl}>{t.home.statsJoker}</Text>
          <Text style={styles.jokerSub}>
            {completedMod}/10 {t.home.jokerProgress}
          </Text>
        </View>
      </FadeSlideView>

      {/* 1-Click Brawl Stars Party Card */}
      <FadeSlideView delay={90} style={UI.cardElevated}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.iconCircle, { backgroundColor: COLORS.mintSoft, borderColor: 'rgba(46,229,181,0.35)' }]}>
            <Users size={18} color={COLORS.mint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{t.home.partyTitle}</Text>
            <Text style={styles.cardSub}>{t.home.partyDesc}</Text>
          </View>
        </View>

        <SpringButton
          style={[UI.primaryBtn, { marginTop: 14 }]}
          disabled={partyBusy}
          onPress={handleOpenParty}
        >
          {partyBusy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Plus size={17} color="#FFFFFF" />
              <Text style={UI.primaryBtnText}>{t.home.openPartyBtn}</Text>
            </>
          )}
        </SpringButton>

        <View style={styles.joinRow}>
          <TextInput
            style={[UI.input, { flex: 1 }]}
            value={partyCode}
            onChangeText={(txt) => setPartyCode(txt.toUpperCase())}
            autoCapitalize="characters"
            maxLength={6}
            placeholder={t.home.joinCodePlaceholder}
            placeholderTextColor={COLORS.textDim}
          />
          <SpringButton style={UI.secondaryBtn} disabled={partyBusy} onPress={handleJoin}>
            <Text style={UI.secondaryBtnText}>{t.home.joinPartyBtn}</Text>
          </SpringButton>
        </View>
        {partyErr && <Text style={styles.partyErr}>{partyErr}</Text>}
      </FadeSlideView>

      {/* Balanced 2-Column Quick Bento: Recap + Solo Hub */}
      {(onOpenRecap || onOpenSoloAlarms) && (
        <FadeSlideView delay={95} style={styles.bentoRow}>
          {onOpenRecap && (
            <SpringButton style={[UI.card, styles.bentoTile]} onPress={onOpenRecap}>
              <View style={styles.bentoTop}>
                <View style={styles.gradeChipBox}>
                  <Text style={styles.gradeChipLetter}>{todayGrade}</Text>
                </View>
                <Award size={15} color={COLORS.mint} />
              </View>
              <Text style={styles.bentoTitle} numberOfLines={1}>
                {t.nav.recap}
              </Text>
              <Text style={styles.bentoSub} numberOfLines={2}>
                {todayReps} {t.friends.repsUnit} · {questsDoneCount}/3 · {rankLabel}
              </Text>
            </SpringButton>
          )}

          {onOpenSoloAlarms && (
            <SpringButton style={[UI.card, styles.bentoTile, styles.soloHubTile]} onPress={onOpenSoloAlarms}>
              <View style={styles.bentoTop}>
                <View
                  style={[
                    styles.iconCircleSmall,
                    { backgroundColor: COLORS.primarySoft, borderColor: COLORS.borderStrong },
                  ]}
                >
                  <AlarmClock size={16} color={COLORS.primary} />
                </View>
                <ChevronRight size={15} color={COLORS.primary} />
              </View>
              <Text style={styles.bentoTitle} numberOfLines={1}>
                Solo Hub ({soloAlarmCount})
              </Text>
              <Text style={styles.bentoSub} numberOfLines={2}>
                {t.solo.tabAlarms} · {t.solo.tabQuick} · {t.solo.tabDaily}
              </Text>
            </SpringButton>
          )}
        </FadeSlideView>
      )}

      {/* Direct Quick Challenge Shortcut — surfaces Solo Quick mode right on Home */}
      {onOpenQuickChallenge && (
        <FadeSlideView delay={105}>
          <SpringButton style={[UI.card, styles.quickChallengeCard]} onPress={onOpenQuickChallenge}>
            <View style={styles.quickChallengeIcon}>
              <Zap size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.quickChallengeTitle} numberOfLines={1}>
                {t.home.quickChallengeCardTitle}
              </Text>
              <Text style={styles.quickChallengeSub} numberOfLines={1} adjustsFontSizeToFit>
                {t.home.quickChallengeCardSub}
              </Text>
            </View>
            <View style={styles.quickChallengeGoPill}>
              <Text style={styles.quickChallengeGoTxt}>{t.home.quickChallengeStartTag}</Text>
              <ChevronRight size={13} color={COLORS.primary} />
            </View>
          </SpringButton>
        </FadeSlideView>
      )}

      {/* Your Rooms promoted cleanly above Practice Simulator */}
      <FadeSlideView delay={115} style={{ gap: 10 }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t.home.yourRooms}</Text>
          <SpringButton onPress={onOpenRooms}>
            <Text style={{ color: COLORS.mint, fontWeight: '800', fontSize: 13 }}>
              {t.home.openRooms}
            </Text>
          </SpringButton>
        </View>

        {rooms.length === 0 ? (
          <View style={UI.card}>
            <Text style={{ color: COLORS.textMuted, fontSize: 13, lineHeight: 19 }}>
              {t.home.noRooms}
            </Text>
          </View>
        ) : (
          rooms.map((r) => (
            <SpringButton key={r.id} style={UI.card} onPress={() => onOpenRoom(r.id)}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View>
                  <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '800' }}>
                    {r.name}
                  </Text>
                  <Text style={{ color: COLORS.textMuted, fontSize: 12, marginTop: 3 }}>
                    {t.rooms.inviteCode}: {r.invite_code} · {r.member_count}/{r.max_members}{' '}
                    {t.rooms.members} · {r.alarm_count}{' '}
                    {r.alarm_count === 1 ? t.rooms.tabAlarms.replace(/s$/i, '') : t.rooms.tabAlarms}
                  </Text>
                </View>
                <ChevronRight size={18} color={COLORS.mint} />
              </View>
            </SpringButton>
          ))
        )}
      </FadeSlideView>

      {/* Collapsible Custom Lobby Practice Drawer (keeps Home calm & breathable) */}
      <FadeSlideView delay={140} style={UI.card}>
        <SpringButton
          style={styles.cardHeaderRow}
          onPress={() => setShowPractice((v) => !v)}
        >
          <View style={styles.iconCircle}>
            <AlarmClock size={18} color={COLORS.violet} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{t.home.quickSimTitle}</Text>
            <Text style={styles.cardSub}>{t.home.quickSimDesc}</Text>
          </View>
          {showPractice ? (
            <ChevronUp size={18} color={COLORS.mint} />
          ) : (
            <ChevronDown size={18} color={COLORS.textMuted} />
          )}
        </SpringButton>

        {showPractice && (
          <View>
            <View style={styles.stepperRow}>
              <Text style={styles.stepperLabel}>{t.home.lobbySizeLabel}</Text>
              <View style={styles.stepperControls}>
                <SpringButton
                  style={styles.stepBtn}
                  accessibilityLabel="Decrease lobby size"
                  onPress={() => setLobbyPlayers((p) => Math.max(2, p - 1))}
                >
                  <Minus size={16} color={COLORS.text} />
                </SpringButton>
                <AnimatedNumberPop value={lobbyPlayers} style={styles.stepVal} />
                <SpringButton
                  style={styles.stepBtn}
                  accessibilityLabel="Increase lobby size"
                  onPress={() => setLobbyPlayers((p) => Math.min(20, p + 1))}
                >
                  <Plus size={16} color={COLORS.text} />
                </SpringButton>
              </View>
            </View>

            <View
              style={[
                styles.ruleBadge,
                isTwoLosers
                  ? { backgroundColor: COLORS.amberSoft, borderColor: 'rgba(255, 181, 71, 0.42)' }
                  : { backgroundColor: COLORS.mintSoft, borderColor: 'rgba(46, 229, 181, 0.38)' },
              ]}
            >
              <Users size={14} color={isTwoLosers ? COLORS.amber : COLORS.mint} />
              <Text
                style={{
                  color: isTwoLosers ? COLORS.amber : COLORS.mint,
                  fontSize: 13,
                  fontWeight: '800',
                }}
              >
                {isTwoLosers ? t.home.ruleBottomTwo : t.home.ruleBottomOne}
              </Text>
            </View>

            <SpringButton
              style={[UI.primaryBtn, { marginTop: 14 }]}
              disabled={simulating}
              onPress={() => onSimulateRace(Math.max(1, lobbyPlayers - 1))}
            >
              <Zap size={16} color="#FFFFFF" />
              <Text style={UI.primaryBtnText}>
                {simulating
                  ? t.home.creatingDemo
                  : `${t.home.launchLobbyRace} (${lobbyPlayers} ${t.rooms.members})`}
              </Text>
            </SpringButton>
          </View>
        )}
      </FadeSlideView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 16, paddingBottom: 42 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'stretch',
    gap: 12,
    paddingTop: 4,
  },
  sub: { color: COLORS.textMuted, fontSize: 13, fontWeight: '600' },
  name: { color: COLORS.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  eloPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 6,
    backgroundColor: COLORS.mintSoft,
    borderColor: 'rgba(46, 229, 181, 0.35)',
    borderWidth: 1,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  eloText: { color: COLORS.mint, fontWeight: '800', fontSize: 13 },
  penaltyBanner: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(255, 59, 107, 0.5)',
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  penaltyTitle: { color: COLORS.crimson, fontWeight: '900', fontSize: 15 },
  penaltySub: { color: COLORS.text, fontSize: 12, marginTop: 2 },
  redeemPill: {
    backgroundColor: COLORS.crimson,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  redeemPillText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  urgentDareCard: {
    backgroundColor: '#FFF8F4',
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 15,
    gap: 7,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  urgentDareCardCritical: {
    backgroundColor: '#FFF4F6',
    borderColor: COLORS.crimson,
    shadowColor: COLORS.crimson,
  },
  urgentHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  urgentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  urgentPillTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  urgentTimerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(220, 53, 69, 0.35)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  urgentTimerTxt: { color: COLORS.crimson, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  urgentTitle: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  urgentSub: { color: COLORS.crimson, fontSize: 12, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 14 },
  statNum: { color: COLORS.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLbl: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  jokerSub: { color: COLORS.textDim, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  cardSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepperLabel: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '900',
    minWidth: 32,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  ruleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  joinRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  partyErr: { color: COLORS.crimson, fontSize: 12, marginTop: 8, fontWeight: '700' },
  gradeChipBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1.5,
    borderColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeChipLetter: { color: COLORS.mint, fontSize: 16, fontWeight: '900' },
  bentoRow: { flexDirection: 'row', gap: 10 },
  bentoTile: { flex: 1, gap: 6, padding: 14 },
  soloHubTile: {
    borderWidth: 1.5,
    borderColor: 'rgba(240, 90, 55, 0.36)',
    backgroundColor: '#FFFDFB',
  },
  quickChallengeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(240, 90, 55, 0.34)',
    backgroundColor: '#FFF9F5',
  },
  quickChallengeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChallengeTitle: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  quickChallengeSub: { color: COLORS.textMuted, fontSize: 11, lineHeight: 15 },
  quickChallengeGoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  quickChallengeGoTxt: { color: COLORS.primary, fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  bentoTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bentoTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800', marginTop: 2 },
  bentoSub: { color: COLORS.textMuted, fontSize: 11, lineHeight: 15 },
  iconCircleSmall: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextAlarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  nextAlarmText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '800', flex: 1 },
});
