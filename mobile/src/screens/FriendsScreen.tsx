import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Flame,
  Link2,
  Play,
  RotateCcw,
  Share2,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { formatMissionLabel, formatPunishmentSummary } from '../lib/missionLabels';
import {
  FriendChallenge,
  FriendInfo,
  FriendsHubResponse,
  UserProfile,
} from '../lib/types';
import { SendFriendChallengeModal } from '../components/SendFriendChallengeModal';
import { FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';

const WEB_APP_BASE_URL = 'https://kviinzy.github.io/wakerace/';

export function buildFriendInviteLink(code: string): string {
  return `${WEB_APP_BASE_URL}?addFriend=${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function formatRemainingMs(expiresAtIso: string | null | undefined, nowMs: number): string | null {
  if (!expiresAtIso) return null;
  const diffSec = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

interface Props {
  api: ApiClient;
  user: UserProfile;
  hub: FriendsHubResponse | null;
  loading?: boolean;
  initialSubTab?: 'friends' | 'challenges' | 'feed' | 'weekly';
  externalNotice?: string | null;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onStartChallenge: (challenge: FriendChallenge) => void;
}

export function FriendsScreen({
  api,
  user,
  hub,
  loading = false,
  initialSubTab = 'friends',
  externalNotice = null,
  onRefresh,
  onOpenSettings,
  onStartChallenge,
}: Props) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'friends' | 'challenges' | 'feed' | 'weekly'>(initialSubTab);
  const [addInput, setAddInput] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [challengeFriend, setChallengeFriend] = useState<FriendInfo | null>(null);
  const [counterTarget, setCounterTarget] = useState<FriendChallenge | null>(null);
  const [reverseTarget, setReverseTarget] = useState<FriendChallenge | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (externalNotice) setStatusMsg(externalNotice);
  }, [externalNotice]);

  const myCode = hub?.my_friend_code || user.friend_code || '------';
  const startHr = hub?.active_start_hour ?? user.active_start_hour ?? 0;
  const endHr = hub?.active_end_hour ?? user.active_end_hour ?? 24;
  const activeHoursOff = startHr === 0 && endHr >= 24;

  const friends = hub?.friends ?? [];
  const incomingReqs = hub?.incoming_requests ?? [];
  const outgoingReqs = hub?.outgoing_requests ?? [];
  const challenges = hub?.challenges ?? [];
  const feed = hub?.feed ?? [];
  const leaderboard = hub?.weekly_leaderboard ?? [];

  const hasActiveExpiring = challenges.some((c) => c.status === 'active' && !!c.expires_at);
  useEffect(() => {
    if (!hasActiveExpiring) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasActiveExpiring]);

  const myInviteLink = buildFriendInviteLink(myCode);

  const copyMyCode = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(myCode);
      } else {
        await Share.share({ message: myCode });
      }
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {}
  };

  const copyMyLink = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(myInviteLink);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
        return;
      }
      await Share.share({
        message: `${t.friends.friendLinkInviteMsg}\n${myInviteLink}\n(WakeRace code: ${myCode})`,
      });
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleAddFriend = async () => {
    const clean = addInput.trim();
    if (!clean) return;
    setAddBusy(true);
    setStatusMsg(null);
    try {
      // Allow pasting either a raw code/username OR a full WakeRace invite URL!
      const urlMatch = clean.match(/(?:addFriend=|add-friend\/)([A-Za-z0-9_-]{3,24})/i);
      const identifier = urlMatch ? urlMatch[1] : clean;
      await api.sendFriendRequest(identifier);
      setAddInput('');
      setStatusMsg(t.friends.requestSentMsg);
      onRefresh();
    } catch (e: any) {
      setStatusMsg(e?.message || 'Failed to send request');
    } finally {
      setAddBusy(false);
    }
  };

  const handleRespondReq = async (reqId: string, action: 'accept' | 'decline') => {
    try {
      await api.respondFriendRequest(reqId, action);
      onRefresh();
    } catch {}
  };

  const handleRespondChallenge = async (chId: string, action: 'accept' | 'decline') => {
    try {
      await api.respondFriendChallenge(chId, action);
      onRefresh();
    } catch (e: any) {
      setStatusMsg(e?.message || 'Failed');
    }
  };

  const handleReactFeed = async (actId: string, reaction: 'hype' | 'roast') => {
    try {
      await api.reactFeedItem(actId, reaction);
      onRefresh();
    } catch {}
  };

  const actionableChallenges = challenges.filter((c) => {
    if (c.status === 'active') {
      if (c.kind === 'live_duel') {
        const iDone =
          (c.sender_id === user.id && c.sender_elapsed_ms != null) ||
          (c.recipient_id === user.id && c.recipient_elapsed_ms != null);
        return !iDone;
      }
      return c.recipient_id === user.id;
    }
    if (
      (c.status === 'pending_offer' || c.status === 'counter_offered') &&
      c.turn_user_id === user.id
    ) {
      return true;
    }
    return false;
  });

  // Sort actionable challenges first in Dares tab so urgent dares are ALWAYS on top!
  const orderedChallenges = [...challenges].sort((a, b) => {
    const aAct = actionableChallenges.some((x) => x.id === a.id) ? 0 : 1;
    const bAct = actionableChallenges.some((x) => x.id === b.id) ? 0 : 1;
    return aAct - bAct;
  });

  const topUrgent = actionableChallenges[0] ?? null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Header with Friend Code */}
        <FadeSlideView style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t.friends.title}</Text>
            <Text style={styles.sub}>{t.friends.subtitle}</Text>
          </View>
          <SpringButton style={styles.codePill} onPress={copyMyCode}>
            {copiedCode ? (
              <Check size={13} color={COLORS.mint} />
            ) : (
              <Copy size={13} color={COLORS.mint} />
            )}
            <Text style={styles.codeText}>{copiedCode ? t.rooms.copied : myCode}</Text>
          </SpringButton>
        </FadeSlideView>

        {/* Urgent Actionable Dare Banner inside Friends if not currently on Dares tab */}
        {topUrgent && subTab !== 'challenges' && (
          <FadeSlideView delay={15}>
            <SpringButton
              style={styles.urgentBanner}
              onPress={() => {
                if (topUrgent.status === 'active') {
                  onStartChallenge(topUrgent);
                } else {
                  setSubTab('challenges');
                }
              }}
            >
              <View style={styles.urgentTopRow}>
                <View style={styles.urgentBadge}>
                  <Flame size={11} color="#FFFFFF" />
                  <Text style={styles.urgentBadgeTxt}>
                    {topUrgent.kind === 'mandatory_daily' || topUrgent.kind === 'uno_reverse'
                      ? t.friends.urgentDareBannerBadge
                      : t.friends.urgentDuelBannerBadge}
                  </Text>
                </View>
                {topUrgent.expires_at && (
                  <View style={styles.urgentTimerPill}>
                    <Clock size={11} color={COLORS.crimson} />
                    <Text style={styles.urgentTimerTxt}>
                      {formatRemainingMs(topUrgent.expires_at, nowMs)} {t.friends.timeLeftShort}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={styles.urgentMission}>
                {topUrgent.sender_name}: {formatMissionLabel(topUrgent.mission.config, t)}
              </Text>
              <Text style={styles.urgentPenalty}>
                {formatPunishmentSummary(topUrgent.punishment, t)}
              </Text>
              <View style={styles.urgentCtaRow}>
                <View style={styles.urgentCtaPrimary}>
                  <Play size={13} color="#FFFFFF" />
                  <Text style={styles.urgentCtaPrimaryTxt}>
                    {topUrgent.status === 'active'
                      ? t.friends.startNowShort
                      : `${t.friends.openDaresBtn} (${actionableChallenges.length})`}
                  </Text>
                </View>
              </View>
            </SpringButton>
          </FadeSlideView>
        )}

        {/* Active Hours Strip */}
        <FadeSlideView delay={25} style={styles.activeHoursStrip}>
          <Clock size={14} color={activeHoursOff ? COLORS.textMuted : COLORS.primary} />
          <Text style={styles.activeHoursTxt}>
            {t.friends.yourActiveHours}:{' '}
            {activeHoursOff
              ? t.settings.activeHoursOffLabel
              : `${String(startHr).padStart(2, '0')}:00–${String(endHr).padStart(2, '0')}:00`}
          </Text>
          <SpringButton style={styles.editHoursBtn} onPress={onOpenSettings}>
            <Text style={styles.editHoursBtnTxt}>{t.friends.editHours}</Text>
          </SpringButton>
        </FadeSlideView>

        {/* Add Friend + 1-Tap Share Friend Link */}
        <FadeSlideView delay={45} style={UI.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.secSmall}>{t.friends.addFriendTitle}</Text>
            <SpringButton style={styles.shareLinkPill} onPress={copyMyLink}>
              {copiedLink ? (
                <Check size={12} color={COLORS.mint} />
              ) : Platform.OS === 'web' ? (
                <Link2 size={12} color={COLORS.primary} />
              ) : (
                <Share2 size={12} color={COLORS.primary} />
              )}
              <Text style={[styles.shareLinkPillTxt, copiedLink && { color: COLORS.mint }]}>
                {copiedLink
                  ? t.friends.linkCopied
                  : Platform.OS === 'web'
                    ? t.friends.copyLinkBtn
                    : t.friends.shareLinkBtn}
              </Text>
            </SpringButton>
          </View>
          <View style={styles.addRow}>
            <TextInput
              style={[UI.input, { flex: 1, minWidth: 0 }]}
              value={addInput}
              onChangeText={setAddInput}
              placeholder={t.friends.addPlaceholder}
              placeholderTextColor={COLORS.textDim}
              autoCapitalize="none"
            />
            <SpringButton style={[UI.primaryBtn, styles.addFriendBtn]} disabled={addBusy} onPress={handleAddFriend}>
              {addBusy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <UserPlus size={15} color="#FFFFFF" />
                  <Text style={UI.primaryBtnText}>{t.friends.addBtn}</Text>
                </>
              )}
            </SpringButton>
          </View>
          {statusMsg && <Text style={styles.statusNotice}>{statusMsg}</Text>}
        </FadeSlideView>

        {/* Pending Requests */}
        {(incomingReqs.length > 0 || outgoingReqs.length > 0) && (
          <FadeSlideView delay={65} style={[UI.cardElevated, { gap: 10, borderColor: 'rgba(240,90,55,0.35)' }]}>
            <Text style={styles.secSmall}>
              {t.friends.pendingRequests} ({incomingReqs.length + outgoingReqs.length})
            </Text>
            {incomingReqs.map((r) => (
              <View key={r.id} style={styles.reqRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reqName}>{r.from_display_name}</Text>
                  <Text style={styles.reqMeta}>
                    @{r.from_username} · {r.from_friend_code}
                  </Text>
                </View>
                <SpringButton
                  style={[UI.mintBtn, { paddingVertical: 8, paddingHorizontal: 12 }]}
                  onPress={() => handleRespondReq(r.id, 'accept')}
                >
                  <Check size={14} color="#FFFFFF" />
                </SpringButton>
                <SpringButton
                  style={[UI.dangerBtn, { paddingVertical: 8, paddingHorizontal: 12 }]}
                  onPress={() => handleRespondReq(r.id, 'decline')}
                >
                  <X size={14} color={COLORS.crimson} />
                </SpringButton>
              </View>
            ))}
            {outgoingReqs.map((r) => (
              <View key={r.id} style={styles.reqRow}>
                <Text style={{ color: COLORS.textMuted, fontSize: 12, flex: 1 }}>
                  → {r.to_display_name} (@{r.to_username}) · {t.friends.waitingApproval}
                </Text>
              </View>
            ))}
          </FadeSlideView>
        )}

        {/* Sub-Tabs */}
        <SlidingTabBar
          variant="segment"
          activeKey={subTab}
          onSelect={setSubTab}
          items={[
            { key: 'friends', label: `${t.friends.tabFriends} (${friends.length})` },
            {
              key: 'challenges',
              label:
                actionableChallenges.length > 0
                  ? `${t.friends.tabChallenges} (${actionableChallenges.length})`
                  : t.friends.tabChallenges,
              badge: actionableChallenges.length > 0,
            },
            { key: 'feed', label: t.friends.tabFeed },
            { key: 'weekly', label: t.friends.tabWeekly },
          ]}
        />

        {loading && !hub && <ActivityIndicator color={COLORS.mint} style={{ marginTop: 20 }} />}

        {/* Tab 1: Friends List & H2H */}
        {subTab === 'friends' &&
          (friends.length === 0 ? (
            <View style={[UI.card, { alignItems: 'center', paddingVertical: 28, gap: 10 }]}>
              <View style={styles.emptyIconBadge}>
                <Users size={30} color={COLORS.primary} />
              </View>
              <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center', maxWidth: 270, lineHeight: 19 }}>
                {t.friends.noFriends}
              </Text>
              <SpringButton style={[UI.secondaryBtn, { marginTop: 4 }]} onPress={copyMyLink}>
                <Share2 size={14} color={COLORS.primary} />
                <Text style={UI.secondaryBtnText}>
                  {copiedLink ? t.friends.linkCopied : t.friends.shareLinkBtn}
                </Text>
              </SpringButton>
            </View>
          ) : (
            friends.map((f) => (
              <FadeSlideView key={f.user_id} style={[UI.cardElevated, { gap: 12 }]}>
                <View style={styles.friendTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.friendName}>{f.display_name}</Text>
                    <Text style={styles.friendMeta}>
                      @{f.username} · {f.elo} ELO
                      {f.active_start_hour === 0 && f.active_end_hour >= 24
                        ? ''
                        : ` · ${String(f.active_start_hour).padStart(2, '0')}-${String(f.active_end_hour).padStart(2, '0')}h`}
                    </Text>
                  </View>
                  <View style={styles.mutualBadge}>
                    <Flame size={13} color={COLORS.amber} />
                    <Text style={styles.mutualTxt}>{f.mutual_streak}d</Text>
                  </View>
                </View>

                <View style={styles.h2hGrid}>
                  <View style={styles.h2hBox}>
                    <Text style={styles.h2hVal}>{f.today_reps}</Text>
                    <Text style={styles.h2hLbl}>{t.friends.todayReps}</Text>
                  </View>
                  <View style={styles.h2hBox}>
                    <Text style={styles.h2hVal}>
                      {f.h2h.sent_completed}/{f.h2h.sent_failed}
                    </Text>
                    <Text style={styles.h2hLbl}>{t.friends.h2hSent}</Text>
                  </View>
                  <View style={styles.h2hBox}>
                    <Text style={styles.h2hVal}>
                      {f.h2h.received_completed}/{f.h2h.received_failed}
                    </Text>
                    <Text style={styles.h2hLbl}>{t.friends.h2hRecv}</Text>
                  </View>
                  <View style={styles.h2hBox}>
                    <Text style={styles.h2hVal}>
                      {f.h2h.duels_won}-{f.h2h.duels_lost}
                    </Text>
                    <Text style={styles.h2hLbl}>{t.friends.h2hDuels}</Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <SpringButton
                    style={[UI.primaryBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={() => {
                      setCounterTarget(null);
                      setReverseTarget(null);
                      setChallengeFriend(f);
                    }}
                  >
                    <Swords size={15} color="#FFFFFF" />
                    <Text style={[UI.primaryBtnText, { fontSize: 13 }]}>
                      {t.friends.challengeBtn}
                    </Text>
                  </SpringButton>

                  <SpringButton
                    style={[
                      UI.secondaryBtn,
                      confirmRemoveId === f.user_id && { borderColor: COLORS.crimson },
                    ]}
                    onPress={async () => {
                      if (confirmRemoveId !== f.user_id) {
                        setConfirmRemoveId(f.user_id);
                        return;
                      }
                      await api.removeFriend(f.user_id).catch(() => {});
                      setConfirmRemoveId(null);
                      onRefresh();
                    }}
                  >
                    <Trash2
                      size={15}
                      color={confirmRemoveId === f.user_id ? COLORS.crimson : COLORS.textMuted}
                    />
                  </SpringButton>
                </View>
              </FadeSlideView>
            ))
          ))}

        {/* Tab 2: Challenges & Duels */}
        {subTab === 'challenges' &&
          (orderedChallenges.length === 0 ? (
            <View style={[UI.card, { alignItems: 'center', paddingVertical: 26 }]}>
              <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center' }}>
                {t.friends.noChallenges}
              </Text>
            </View>
          ) : (
            orderedChallenges.map((ch) => {
              const iAmSender = ch.sender_id === user.id;
              const iAmRecipient = ch.recipient_id === user.id;
              const isMyTurnOffer =
                (ch.status === 'pending_offer' || ch.status === 'counter_offered') &&
                ch.turn_user_id === user.id;
              const isWaitingOffer =
                (ch.status === 'pending_offer' || ch.status === 'counter_offered') &&
                ch.turn_user_id !== user.id;
              const canPlayActive =
                ch.status === 'active' &&
                (ch.kind === 'live_duel'
                  ? !(
                      (iAmSender && ch.sender_elapsed_ms != null) ||
                      (iAmRecipient && ch.recipient_elapsed_ms != null)
                    )
                  : iAmRecipient);
              const isUrgentCard = canPlayActive || isMyTurnOffer;
              const isMandatoryActive =
                canPlayActive && (ch.kind === 'mandatory_daily' || ch.kind === 'uno_reverse');
              const remainingLabel =
                ch.status === 'active' ? formatRemainingMs(ch.expires_at, nowMs) : null;

              const canUnoReverse =
                ch.kind === 'mandatory_daily' &&
                ch.status === 'completed' &&
                iAmRecipient &&
                ch.reverse_available &&
                !ch.reverse_used;

              const kindLabel =
                ch.kind === 'mandatory_daily'
                  ? t.friends.kindMandatory
                  : ch.kind === 'live_duel'
                    ? t.friends.kindDuel
                    : ch.kind === 'uno_reverse'
                      ? t.friends.kindReverse
                      : t.friends.kindOffer;

              const kindColor =
                ch.kind === 'live_duel'
                  ? COLORS.amber
                  : ch.kind === 'uno_reverse'
                    ? COLORS.violet
                    : ch.kind === 'mandatory_daily'
                      ? COLORS.crimson
                      : COLORS.primary;

              return (
                <FadeSlideView
                  key={ch.id}
                  style={[
                    UI.cardElevated,
                    { gap: 10 },
                    isUrgentCard && {
                      borderWidth: 1.5,
                      borderColor: isMandatoryActive ? COLORS.crimson : COLORS.primary,
                      backgroundColor: isMandatoryActive ? '#FFF6F7' : '#FFFBF7',
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View
                      style={[
                        styles.kindPill,
                        {
                          borderColor: isMandatoryActive ? COLORS.crimson : `${kindColor}66`,
                          backgroundColor: isMandatoryActive ? COLORS.crimson : `${kindColor}18`,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kindPillTxt,
                          { color: isMandatoryActive ? '#FFFFFF' : kindColor },
                        ]}
                      >
                        {isMandatoryActive ? t.friends.urgentDareBannerBadge : kindLabel}
                      </Text>
                    </View>
                    {remainingLabel ? (
                      <View style={styles.urgentTimerPill}>
                        <Clock size={11} color={COLORS.crimson} />
                        <Text style={styles.urgentTimerTxt}>
                          {remainingLabel} {t.friends.timeLeftShort}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.statusTag}>{ch.status.replace('_', ' ').toUpperCase()}</Text>
                    )}
                  </View>

                  <Text style={styles.chTitle}>
                    {ch.sender_name} → {ch.recipient_name}
                  </Text>
                  <Text style={styles.chMission}>
                    {formatMissionLabel(ch.mission.config, t)}
                  </Text>
                  <Text style={styles.chPunishment}>
                    {formatPunishmentSummary(ch.punishment, t)} · {ch.deadline_minutes}m
                  </Text>
                  {ch.note && <Text style={styles.chNote}>“{ch.note}”</Text>}

                  {ch.kind === 'live_duel' && ch.status === 'completed' && (
                    <Text style={{ color: COLORS.mint, fontSize: 12, fontWeight: '800' }}>
                      🏆{' '}
                      {ch.winner_id === ch.sender_id ? ch.sender_name : ch.recipient_name}{' '}
                      {t.friends.wonDuel}
                    </Text>
                  )}

                  {canPlayActive && (
                    <SpringButton
                      style={isMandatoryActive ? UI.primaryBtn : UI.mintBtn}
                      onPress={() => onStartChallenge(ch)}
                    >
                      <Play size={16} color="#FFFFFF" />
                      <Text style={UI.mintBtnText}>{t.friends.startChallengeNow}</Text>
                    </SpringButton>
                  )}

                  {isMyTurnOffer && (
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <SpringButton
                        style={[UI.mintBtn, { flex: 1, paddingVertical: 10 }]}
                        onPress={() => handleRespondChallenge(ch.id, 'accept')}
                      >
                        <Text style={[UI.mintBtnText, { fontSize: 12 }]}>{t.friends.acceptOffer}</Text>
                      </SpringButton>
                      <SpringButton
                        style={[UI.secondaryBtn, { paddingVertical: 10 }]}
                        onPress={() => {
                          setChallengeFriend(
                            friends.find(
                              (fr) => fr.user_id === (iAmSender ? ch.recipient_id : ch.sender_id)
                            ) ?? null
                          );
                          setReverseTarget(null);
                          setCounterTarget(ch);
                        }}
                      >
                        <Text style={[UI.secondaryBtnText, { fontSize: 12 }]}>
                          {t.friends.counterOffer}
                        </Text>
                      </SpringButton>
                      <SpringButton
                        style={[UI.dangerBtn, { paddingVertical: 10 }]}
                        onPress={() => handleRespondChallenge(ch.id, 'decline')}
                      >
                        <X size={15} color={COLORS.crimson} />
                      </SpringButton>
                    </View>
                  )}

                  {isWaitingOffer && (
                    <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>
                      ⏳ {t.friends.waitingFriendTurn}
                    </Text>
                  )}

                  {canUnoReverse && (
                    <SpringButton
                      style={[
                        UI.primaryBtn,
                        { backgroundColor: COLORS.violet, shadowColor: COLORS.violet },
                      ]}
                      onPress={() => {
                        setChallengeFriend(null);
                        setCounterTarget(null);
                        setReverseTarget(ch);
                      }}
                    >
                      <RotateCcw size={15} color="#FFFFFF" />
                      <Text style={UI.primaryBtnText}>{t.friends.unoReverseBtn}</Text>
                    </SpringButton>
                  )}
                </FadeSlideView>
              );
            })
          ))}

        {/* Tab 3: Activity Feed */}
        {subTab === 'feed' &&
          (feed.length === 0 ? (
            <View style={[UI.card, { alignItems: 'center', paddingVertical: 26 }]}>
              <Text style={{ color: COLORS.textMuted, fontSize: 13 }}>{t.friends.noFeed}</Text>
            </View>
          ) : (
            feed.map((item) => (
              <FadeSlideView key={item.id} style={[UI.cardElevated, { gap: 8 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.feedAuthor}>{item.display_name}</Text>
                  <Text style={styles.feedTime}>
                    {new Date(item.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <Text style={styles.feedSummary}>{item.summary}</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                  <SpringButton
                    style={[
                      styles.reactPill,
                      item.my_reaction === 'hype' && {
                        borderColor: COLORS.amber,
                        backgroundColor: COLORS.amberSoft,
                      },
                    ]}
                    onPress={() => handleReactFeed(item.id, 'hype')}
                  >
                    <Text style={styles.reactTxt}>🔥 {t.friends.hypeBtn} ({item.hype_count})</Text>
                  </SpringButton>
                  <SpringButton
                    style={[
                      styles.reactPill,
                      item.my_reaction === 'roast' && {
                        borderColor: COLORS.crimson,
                        backgroundColor: COLORS.crimsonSoft,
                      },
                    ]}
                    onPress={() => handleReactFeed(item.id, 'roast')}
                  >
                    <Text style={styles.reactTxt}>🤡 {t.friends.roastBtn} ({item.roast_count})</Text>
                  </SpringButton>
                </View>
              </FadeSlideView>
            ))
          ))}

        {/* Tab 4: Weekly Leaderboard */}
        {subTab === 'weekly' && (
          <View style={{ gap: 10 }}>
            {leaderboard.map((entry) => (
              <FadeSlideView
                key={entry.user_id}
                style={[
                  UI.cardElevated,
                  styles.lbRow,
                  entry.is_me && { borderColor: COLORS.mint },
                  entry.rank === 1 && { borderColor: 'rgba(255,181,71,0.6)' },
                ]}
              >
                <View style={styles.rankCircle}>
                  {entry.rank === 1 ? (
                    <Crown size={16} color={COLORS.amber} />
                  ) : (
                    <Text style={styles.rankNum}>#{entry.rank}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lbName}>
                    {entry.display_name} {entry.is_me ? `(${t.friends.youLabel})` : ''}
                  </Text>
                  <Text style={styles.lbMeta}>
                    {entry.weekly_reps} {t.friends.repsUnit} · {entry.streak}d 🔥 ·{' '}
                    {entry.duels_won}W
                  </Text>
                </View>
                <View style={styles.ptsPill}>
                  <Zap size={12} color={COLORS.mint} />
                  <Text style={styles.ptsTxt}>{entry.weekly_points}</Text>
                </View>
              </FadeSlideView>
            ))}
          </View>
        )}
      </ScrollView>

      <SendFriendChallengeModal
        visible={!!challengeFriend || !!counterTarget || !!reverseTarget}
        api={api}
        friend={challengeFriend}
        counterTarget={counterTarget}
        reverseTarget={reverseTarget}
        onClose={() => {
          setChallengeFriend(null);
          setCounterTarget(null);
          setReverseTarget(null);
        }}
        onSent={onRefresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 42 },
  header: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  title: { color: COLORS.text, fontSize: 25, fontWeight: '900' },
  sub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 6,
    backgroundColor: COLORS.mintSoft,
    borderColor: 'rgba(22,156,107,0.38)',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  codeText: { color: COLORS.mint, fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  shareLinkPill: {
    width: 116,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  shareLinkPillTxt: { color: COLORS.primary, fontSize: 11, fontWeight: '800' },
  addFriendBtn: {
    width: 116,
    paddingHorizontal: 10,
  },
  urgentBanner: {
    backgroundColor: '#FFF5F6',
    borderColor: COLORS.crimson,
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 14,
    gap: 7,
    shadowColor: COLORS.crimson,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  urgentTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.crimson,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  urgentBadgeTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  urgentTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(220,53,69,0.35)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  urgentTimerTxt: { color: COLORS.crimson, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  urgentMission: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  urgentPenalty: { color: COLORS.crimson, fontSize: 12, fontWeight: '700' },
  urgentCtaRow: { flexDirection: 'row', marginTop: 2 },
  urgentCtaPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.crimson,
    borderRadius: 12,
    paddingVertical: 10,
  },
  urgentCtaPrimaryTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  activeHoursStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  activeHoursTxt: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', flex: 1 },
  editHoursBtn: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  editHoursBtnTxt: { color: COLORS.primary, fontSize: 11, fontWeight: '800' },
  secSmall: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  statusNotice: { color: COLORS.mint, fontSize: 12, fontWeight: '700', marginTop: 8 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reqName: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  reqMeta: { color: COLORS.textMuted, fontSize: 11 },
  friendTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  friendName: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  friendMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  mutualBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.amberSoft,
    borderColor: 'rgba(255,181,71,0.45)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  mutualTxt: { color: COLORS.amber, fontSize: 12, fontWeight: '900' },
  h2hGrid: { flexDirection: 'row', gap: 6 },
  h2hBox: {
    flex: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 2,
  },
  h2hVal: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  h2hLbl: { color: COLORS.textDim, fontSize: 10, fontWeight: '700' },
  kindPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  kindPillTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  statusTag: { color: COLORS.textDim, fontSize: 10, fontWeight: '800' },
  chTitle: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  chMission: { color: COLORS.mint, fontSize: 13, fontWeight: '800' },
  chPunishment: { color: COLORS.textMuted, fontSize: 12 },
  chNote: { color: COLORS.text, fontSize: 12, fontStyle: 'italic' },
  feedAuthor: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  feedTime: { color: COLORS.textDim, fontSize: 11, fontWeight: '700' },
  feedSummary: { color: COLORS.textMuted, fontSize: 13, lineHeight: 18 },
  reactPill: {
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  reactTxt: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  lbRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rankCircle: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankNum: { color: COLORS.text, fontSize: 13, fontWeight: '900' },
  lbName: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  lbMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  ptsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mintSoft,
    borderColor: 'rgba(22,156,107,0.38)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  ptsTxt: { color: COLORS.mint, fontSize: 12, fontWeight: '900' },
  emptyIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(240, 90, 55, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
