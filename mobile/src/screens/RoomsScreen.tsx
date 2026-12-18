import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronRight, Minus, Plus, Users } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { RoomSummary } from '../lib/types';
import { AnimatedNumberPop, FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  api: ApiClient;
  rooms: RoomSummary[];
  onRefresh: () => void;
  onSelectRoom: (roomId: string) => void;
}

export function RoomsScreen({ api, rooms, onRefresh, onSelectRoom }: Props) {
  const { t } = useI18n();
  const [roomName, setRoomName] = useState('');
  const [maxMembers, setMaxMembers] = useState(20);
  const [inviteCode, setInviteCode] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const handleCreate = async () => {
    if (roomName.trim().length < 2) return;
    setErr(null);
    try {
      const detail = await api.createRoom(roomName.trim(), maxMembers);
      setRoomName('');
      onRefresh();
      onSelectRoom(detail.id);
    } catch (e: any) {
      setErr(e?.message || 'Error creating room');
    }
  };

  const handleJoin = async () => {
    if (inviteCode.trim().length < 4) return;
    setErr(null);
    try {
      const detail = await api.joinRoom(inviteCode.trim());
      setInviteCode('');
      onRefresh();
      onSelectRoom(detail.id);
    } catch (e: any) {
      setErr(e?.message || 'Invalid invite code');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <FadeSlideView>
        <Text style={styles.title}>{t.rooms.title}</Text>
      </FadeSlideView>

      <FadeSlideView delay={50} style={UI.cardElevated}>
        <Text style={styles.label}>{t.rooms.createRoom}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[UI.input, { flex: 1 }]}
            value={roomName}
            onChangeText={setRoomName}
            placeholder={t.rooms.roomNamePlaceholder}
            placeholderTextColor={COLORS.textDim}
          />
          <SpringButton style={UI.primaryBtn} onPress={handleCreate}>
            <Plus size={16} color="#FFFFFF" />
            <Text style={UI.primaryBtnText}>{t.rooms.createBtn}</Text>
          </SpringButton>
        </View>

        <View style={styles.capStepperRow}>
          <Text style={styles.capLabel}>{t.rooms.maxPlayersLabel}</Text>
          <View style={styles.stepperControls}>
            <SpringButton
              style={styles.stepBtn}
              onPress={() => setMaxMembers((c) => Math.max(2, c - 1))}
            >
              <Minus size={15} color={COLORS.text} />
            </SpringButton>
            <AnimatedNumberPop value={maxMembers} style={styles.stepVal} />
            <SpringButton
              style={styles.stepBtn}
              onPress={() => setMaxMembers((c) => Math.min(20, c + 1))}
            >
              <Plus size={15} color={COLORS.text} />
            </SpringButton>
          </View>
        </View>
      </FadeSlideView>

      <FadeSlideView delay={100} style={UI.card}>
        <Text style={styles.label}>{t.rooms.joinRoom}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[UI.input, { flex: 1 }]}
            value={inviteCode}
            onChangeText={setInviteCode}
            autoCapitalize="characters"
            placeholder={t.rooms.inviteCodePlaceholder}
            placeholderTextColor={COLORS.textDim}
          />
          <SpringButton style={UI.secondaryBtn} onPress={handleJoin}>
            <Text style={UI.secondaryBtnText}>{t.rooms.joinBtn}</Text>
          </SpringButton>
        </View>
      </FadeSlideView>

      {err && <Text style={{ color: COLORS.crimson, textAlign: 'center' }}>{err}</Text>}

      <FadeSlideView delay={140} style={{ gap: 10 }}>
        {rooms.length === 0 ? (
          <View style={[UI.card, { alignItems: 'center', paddingVertical: 28, gap: 10 }]}>
            <View style={styles.emptyIconBadge}>
              <Users size={30} color={COLORS.primary} />
            </View>
            <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center', maxWidth: 270, lineHeight: 19 }}>
              {t.rooms.noRooms}
            </Text>
          </View>
        ) : (
          rooms.map((r) => (
            <SpringButton key={r.id} style={UI.cardElevated} onPress={() => onSelectRoom(r.id)}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={styles.iconBox}>
                    <Users size={18} color="#FFFFFF" />
                  </View>
                  <View>
                    <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '800' }}>
                      {r.name}
                    </Text>
                    <Text style={{ color: COLORS.textMuted, fontSize: 12, marginTop: 2 }}>
                      {t.rooms.inviteCode}: {r.invite_code} · {r.member_count}/{r.max_members}{' '}
                      {t.rooms.members}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={18} color={COLORS.mint} />
              </View>
            </SpringButton>
          ))
        )}
      </FadeSlideView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 40 },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  label: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  capStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  capLabel: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: {
    color: COLORS.primary,
    fontSize: 19,
    fontWeight: '900',
    minWidth: 28,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
