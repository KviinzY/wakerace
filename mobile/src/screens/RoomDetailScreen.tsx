import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ArrowLeft,
  CalendarOff,
  Check,
  Copy,
  Flame,
  Minus,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { formatMissionLabel, formatPunishmentSummary } from '../lib/missionLabels';
import { cancelAlarm, scheduleAlarm } from '../lib/nativeBlocker';
import {
  RaceSummary,
  RoomChatMessage,
  RoomDetail,
  SharedAlarm,
  UserProfile,
} from '../lib/types';
import { AnimatedNumberPop, AppSwitch, FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';

interface Props {
  api: ApiClient;
  user: UserProfile;
  roomId: string;
  onBack: () => void;
  onOpenBuilder: (roomId: string) => void;
  onRaceTriggered: (race: RaceSummary, alarm: SharedAlarm) => void;
}

export function RoomDetailScreen({
  api,
  user,
  roomId,
  onBack,
  onOpenBuilder,
  onRaceTriggered,
}: Props) {
  const { t } = useI18n();
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [tab, setTab] = useState<'alarms' | 'board' | 'shame' | 'chat'>('alarms');
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const [simPlayers, setSimPlayers] = useState(6);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    try {
      const [r, m] = await Promise.all([api.getRoom(roomId), api.listMessages(roomId)]);
      setRoom(r);
      setMessages(m);
    } catch {}
  };

  useEffect(() => {
    load();
  }, [roomId]);

  const copyCode = async () => {
    if (!room) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(room.invite_code);
      } else {
        await Share.share({ message: `Join my WakeRace room "${room.name}"! Code: ${room.invite_code}` });
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleSendChat = async () => {
    if (!chatText.trim()) return;
    try {
      const msg = await api.postMessage(roomId, chatText.trim());
      setMessages((p) => [...p, msg]);
      setChatText('');
    } catch {}
  };

  const handleUseJoker = async () => {
    setNotice(null);
    try {
      await api.useJokerPass(roomId);
      setNotice(t.rooms.jokerUsed);
      load();
    } catch (e: any) {
      setNotice(e?.message || 'No Jokers left');
    }
  };

  const handleWeekendVote = async () => {
    try {
      const updated = await api.toggleWeekendVote(roomId);
      setRoom(updated);
    } catch {}
  };

  const handleSabotage = async (punishmentId: string) => {
    try {
      await api.assignSabotage(punishmentId, {
        type: 'pose_exercise',
        exercise: 'pushups',
        target: 25,
      });
      load();
    } catch {}
  };

  if (!room) {
    return (
      <View style={{ padding: 24 }}>
        <Text style={{ color: COLORS.textMuted }}>Loading room...</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={[styles.topBar, { paddingTop: 6 }]}>
        <SpringButton style={[UI.pill, styles.topPill]} onPress={onBack}>
          <ArrowLeft size={16} color={COLORS.text} />
        </SpringButton>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={styles.roomTitle}>{room.name}</Text>
          <Text style={{ color: COLORS.mint, fontSize: 11, fontWeight: '800' }}>
            {room.members.length}/{room.max_members} {t.rooms.members}
          </Text>
        </View>
        <SpringButton style={[UI.pill, styles.topPill]} onPress={copyCode}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {copied ? (
              <Check size={13} color={COLORS.mint} />
            ) : (
              <Copy size={13} color={COLORS.mint} />
            )}
            <Text style={{ color: COLORS.mint, fontWeight: '800', fontSize: 12 }}>
              {copied ? t.rooms.copied : room.invite_code}
            </Text>
          </View>
        </SpringButton>
      </View>

      <View style={styles.metaRow}>
        <View style={styles.metaChip}>
          <Trophy size={13} color={COLORS.amber} />
          <Text style={styles.metaText} numberOfLines={1} adjustsFontSizeToFit>
            {room.weekly_pot_points} pts
          </Text>
        </View>
        <SpringButton style={styles.metaChip} onPress={handleWeekendVote}>
          <CalendarOff size={13} color={COLORS.violet} />
          <Text style={styles.metaText} numberOfLines={1} adjustsFontSizeToFit>
            Free Day ({room.weekend_free_votes.length}/{room.members.length})
          </Text>
        </SpringButton>
        <SpringButton style={styles.metaChip} onPress={handleUseJoker}>
          <Sparkles size={13} color={COLORS.mint} />
          <Text style={styles.metaText} numberOfLines={1} adjustsFontSizeToFit>
            {t.home.statsJoker}
          </Text>
        </SpringButton>
      </View>

      {notice && (
        <View style={[UI.card, { borderColor: COLORS.primary }]}>
          <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '700' }}>{notice}</Text>
        </View>
      )}

      <SlidingTabBar
        variant="segment"
        activeKey={tab}
        onSelect={setTab}
        items={[
          { key: 'alarms', label: t.rooms.tabAlarms },
          { key: 'board', label: t.rooms.tabBoard },
          { key: 'shame', label: t.rooms.tabShame },
          { key: 'chat', label: t.rooms.tabChat },
        ]}
      />

      {tab === 'alarms' && (
        <FadeSlideView key="tab-alarms" style={{ gap: 12 }}>
          <SpringButton style={UI.primaryBtn} onPress={() => onOpenBuilder(room.id)}>
            <Plus size={17} color="#FFFFFF" />
            <Text style={UI.primaryBtnText}>{t.rooms.addAlarm}</Text>
          </SpringButton>

          {room.alarms.length === 0 ? (
            <View style={UI.card}>
              <Text style={{ color: COLORS.textMuted, fontSize: 13 }}>{t.rooms.noAlarms}</Text>
            </View>
          ) : (
            room.alarms.map((alarm) => (
              <View key={alarm.id} style={UI.cardElevated}>
                <View style={styles.alarmHeader}>
                  <View>
                    <Text style={styles.alarmTime}>
                      {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
                    </Text>
                    <Text style={styles.alarmName}>{alarm.title}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <AppSwitch
                      value={alarm.enabled}
                      onValueChange={async (val) => {
                        await api.toggleAlarm(room.id, alarm.id, val);
                        if (val) {
                          await scheduleAlarm(
                            alarm.id,
                            alarm.title,
                            alarm.hour,
                            alarm.minute,
                            alarm.system_ringtone_uri,
                            alarm.repeat_days
                          ).catch(() => {});
                        } else {
                          await cancelAlarm(alarm.id).catch(() => {});
                        }
                        load();
                      }}
                      activeColor={COLORS.mint}
                    />
                    <SpringButton
                      onPress={async () => {
                        await api.deleteAlarm(room.id, alarm.id);
                        await cancelAlarm(alarm.id).catch(() => {});
                        load();
                      }}
                    >
                      <Trash2 size={17} color={COLORS.textDim} />
                    </SpringButton>
                  </View>
                </View>

                <View style={{ gap: 4, marginTop: 10 }}>
                  {alarm.missions.map((m, idx) => (
                    <Text key={m.id} style={styles.chipLine}>
                      {idx + 1}. {formatMissionLabel(m.config, t)}
                    </Text>
                  ))}
                  {alarm.punishments.map((p, idx) => (
                    <Text key={idx} style={[styles.chipLine, { color: COLORS.crimson }]}>
                      {formatPunishmentSummary(p, t)}
                    </Text>
                  ))}
                </View>

                <View style={styles.simRow}>
                  <Text style={{ color: COLORS.textMuted, fontSize: 12, fontWeight: '700', flex: 1 }}>
                    {t.home.lobbySizeLabel} ({simPlayers < 5 ? t.home.ruleBottomOne : t.home.ruleBottomTwo})
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <SpringButton
                      style={styles.miniStepBtn}
                      onPress={() => setSimPlayers((p) => Math.max(2, p - 1))}
                    >
                      <Minus size={13} color={COLORS.text} />
                    </SpringButton>
                    <AnimatedNumberPop value={simPlayers} style={styles.miniStepVal} />
                    <SpringButton
                      style={styles.miniStepBtn}
                      onPress={() => setSimPlayers((p) => Math.min(20, p + 1))}
                    >
                      <Plus size={13} color={COLORS.text} />
                    </SpringButton>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <SpringButton
                    style={[UI.primaryBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={async () => {
                      const race = await api.startRace(room.id, alarm.id);
                      onRaceTriggered(race, alarm);
                    }}
                  >
                    <Play size={15} color="#FFFFFF" />
                    <Text style={[UI.primaryBtnText, { fontSize: 13 }]}>{t.rooms.startRaceNow}</Text>
                  </SpringButton>
                  <SpringButton
                    style={[UI.secondaryBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={async () => {
                      const race = await api.simulateRace(
                        room.id,
                        alarm.id,
                        Math.max(1, simPlayers - 1),
                        16
                      );
                      onRaceTriggered(race, alarm);
                    }}
                  >
                    <Users size={15} color={COLORS.mint} />
                    <Text style={[UI.secondaryBtnText, { fontSize: 12 }]}>
                      {t.rooms.simCustomLobby} ({simPlayers})
                    </Text>
                  </SpringButton>
                </View>
              </View>
            ))
          )}
        </FadeSlideView>
      )}

      {tab === 'board' && (
        <FadeSlideView key="tab-board" style={{ gap: 10 }}>
          {room.members.map((m, idx) => (
            <View key={m.user_id} style={UI.card}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={styles.rankNum}>#{idx + 1}</Text>
                  <View>
                    <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 15 }}>
                      {m.display_name} {m.user_id === user.id ? '(You)' : ''}
                    </Text>
                    <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>
                      {m.wins}W / {m.losses}L · 🔥 {m.streak}
                      {m.shame_badge ? ` · 🤡 ${m.shame_badge}` : ''}
                    </Text>
                  </View>
                </View>
                <Text style={{ color: COLORS.mint, fontWeight: '900' }}>{m.elo} ELO</Text>
              </View>
            </View>
          ))}
        </FadeSlideView>
      )}

      {tab === 'shame' && (
        <FadeSlideView key="tab-shame" style={{ gap: 10 }}>
          {room.active_punishments.filter((p) => p.status === 'active').length === 0 ? (
            <View style={UI.card}>
              <Text style={{ color: COLORS.textMuted, fontSize: 13 }}>{t.rooms.noShame}</Text>
            </View>
          ) : (
            room.active_punishments
              .filter((p) => p.status === 'active')
              .map((p) => (
                <View key={p.id} style={[UI.card, { borderColor: 'rgba(255, 59, 107, 0.35)' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Flame size={16} color={COLORS.crimson} />
                    <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 15 }}>
                      {p.username}
                    </Text>
                  </View>
                  <Text style={{ color: COLORS.crimson, marginTop: 6, fontSize: 13 }}>
                    {formatPunishmentSummary(p.config, t)}
                  </Text>
                  {p.config.type === 'room_dare_debt' && p.user_id !== user.id && (
                    <SpringButton
                      style={[UI.secondaryBtn, { marginTop: 10 }]}
                      onPress={async () => {
                        await api.approveDarePunishment(p.id);
                        load();
                      }}
                    >
                      <Text style={UI.secondaryBtnText}>{t.rooms.approveDare}</Text>
                    </SpringButton>
                  )}
                  {p.config.type === 'tomorrow_sabotage' && !p.config.mission && (
                    <SpringButton
                      style={[UI.secondaryBtn, { marginTop: 10 }]}
                      onPress={() => handleSabotage(p.id)}
                    >
                      <Zap size={14} color={COLORS.amber} />
                      <Text style={UI.secondaryBtnText}>
                        {t.rooms.assignSabotage} (+25 Push-ups)
                      </Text>
                    </SpringButton>
                  )}
                </View>
              ))
          )}
        </FadeSlideView>
      )}

      {tab === 'chat' && (
        <FadeSlideView key="tab-chat" style={{ gap: 10 }}>
          <View style={{ gap: 8 }}>
            {messages.map((msg) => (
              <View
                key={msg.id}
                style={[
                  UI.card,
                  msg.kind === 'system' && { borderColor: 'rgba(46, 229, 181, 0.35)' },
                ]}
              >
                <Text
                  style={{
                    color: msg.kind === 'system' ? COLORS.mint : COLORS.cyan,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  {msg.username}
                </Text>
                <Text style={{ color: COLORS.text, fontSize: 14, marginTop: 3 }}>{msg.body}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[UI.input, { flex: 1 }]}
              value={chatText}
              onChangeText={setChatText}
              placeholder={t.rooms.chatPlaceholder}
              placeholderTextColor={COLORS.textDim}
              onSubmitEditing={handleSendChat}
            />
            <SpringButton style={UI.primaryBtn} onPress={handleSendChat}>
              <Send size={16} color="#FFFFFF" />
            </SpringButton>
          </View>
        </FadeSlideView>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 40 },
  topBar: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', gap: 10 },
  topPill: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 0,
  },
  roomTitle: { color: COLORS.text, fontSize: 19, fontWeight: '900', textAlign: 'center' },
  metaRow: { flexDirection: 'row', gap: 8, width: '100%' },
  metaChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
  },
  metaText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  alarmHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  alarmTime: { color: COLORS.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  alarmName: { color: COLORS.textMuted, fontSize: 13, fontWeight: '600' },
  chipLine: { color: COLORS.textMuted, fontSize: 12 },
  simRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  miniStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepVal: {
    color: COLORS.mint,
    fontSize: 16,
    fontWeight: '900',
    minWidth: 22,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  rankNum: { color: COLORS.amber, fontWeight: '900', fontSize: 16, width: 28 },
});
