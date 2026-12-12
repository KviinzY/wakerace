import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Home, Settings, ShieldAlert, Users } from 'lucide-react-native';
import { COLORS } from './src/theme';
import { I18nProvider, useI18n } from './src/i18n';
import { ApiClient } from './src/lib/api';
import { WakeRaceSocket } from './src/lib/ws';
import { startAppBlock, stopAppBlock } from './src/lib/nativeBlocker';
import {
  ActivePunishment,
  newUuid,
  PhotoProofSubmission,
  RaceSummary,
  RoomSummary,
  SharedAlarm,
  UserProfile,
} from './src/lib/types';
import { TopographicBackdrop } from './src/components/TopographicBackdrop';
import { FadeSlideView, SlidingTabBar } from './src/components/Motion';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RoomsScreen } from './src/screens/RoomsScreen';
import { RoomDetailScreen } from './src/screens/RoomDetailScreen';
import { AlarmBuilderModal } from './src/components/AlarmBuilderModal';
import { AlarmRingScreen } from './src/screens/AlarmRingScreen';
import { LiveRaceScreen } from './src/screens/LiveRaceScreen';
import { PunishmentsScreen } from './src/screens/PunishmentsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

const DEFAULT_SERVER_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://wakerace-server.onrender.com';

function WakeRaceShell() {
  const { t } = useI18n();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [tab, setTab] = useState<'home' | 'rooms' | 'penalties' | 'settings'>('home');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [builderRoomId, setBuilderRoomId] = useState<string | null>(null);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [punishments, setPunishments] = useState<ActivePunishment[]>([]);
  const [simulating, setSimulating] = useState(false);

  const [ringingState, setRingingState] = useState<{
    race: RaceSummary;
    alarm: SharedAlarm;
  } | null>(null);
  const [liveRaceState, setLiveRaceState] = useState<{
    race: RaceSummary;
    alarm: SharedAlarm;
  } | null>(null);
  const [pendingPeerProof, setPendingPeerProof] = useState<PhotoProofSubmission | null>(null);

  const api = useMemo(() => new ApiClient(serverUrl, token), [serverUrl, token]);
  const wsRef = useRef<WakeRaceSocket | null>(null);

  useEffect(() => {
    AsyncStorage.multiGet(['wakerace_server_url', 'wakerace_token'])
      .then(async (pairs) => {
        const savedUrl = pairs[0][1];
        const savedTok = pairs[1][1];
        const effectiveUrl =
          savedUrl && savedUrl !== 'http://127.0.0.1:8080' ? savedUrl : DEFAULT_SERVER_URL;
        setServerUrl(effectiveUrl);
        if (savedUrl === 'http://127.0.0.1:8080') {
          AsyncStorage.setItem('wakerace_server_url', effectiveUrl).catch(() => {});
        }
        if (savedTok) {
          const client = new ApiClient(effectiveUrl, savedTok);
          try {
            const me = await client.me();
            setToken(savedTok);
            setUser(me);
          } catch {
            AsyncStorage.removeItem('wakerace_token').catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, []);

  const refreshData = async () => {
    if (!token) return;
    try {
      const [r, p, me] = await Promise.all([
        api.listRooms(),
        api.getActivePunishments(),
        api.me(),
      ]);
      setRooms(r);
      setPunishments(p);
      setUser(me);

      for (const item of p) {
        if (item.config.type === 'phone_lockdown' && item.status === 'active') {
          const untilMs = item.expires_at ? new Date(item.expires_at).getTime() : 0;
          await startAppBlock(item.id, ['*'], untilMs, t.penalties.startRedemption);
        } else if (item.config.type === 'app_block' && item.status === 'active') {
          const pkgs = item.config.apps.map((a) => a.android_package);
          const untilMs = item.expires_at ? new Date(item.expires_at).getTime() : 0;
          await startAppBlock(item.id, pkgs, untilMs, t.penalties.startRedemption);
        }
      }
    } catch {}
  };

  useEffect(() => {
    if (!token || !user) return;
    refreshData();

    const sock = new WakeRaceSocket(serverUrl, token, (ev) => {
      if (ev.type === 'race_updated' || ev.type === 'race_finished') {
        setLiveRaceState((prev) =>
          prev && prev.race.id === ev.race.id ? { ...prev, race: ev.race } : prev
        );
        if (ev.type === 'race_finished') refreshData();
      } else if (ev.type === 'photo_proof_submitted') {
        setPendingPeerProof(ev.proof);
      } else if (ev.type === 'punishment_issued') {
        refreshData();
      } else if (ev.type === 'punishment_lifted') {
        stopAppBlock(ev.punishment_id).catch(() => {});
        refreshData();
      }
    });
    wsRef.current = sock;
    return () => sock.close();
  }, [token, serverUrl]);

  useEffect(() => {
    if (selectedRoomId) wsRef.current?.subscribeRoom(selectedRoomId);
  }, [selectedRoomId]);

  const handleQuickSimulate = async (botCount: number) => {
    setSimulating(true);
    try {
      let targetRoomId = rooms[0]?.id;
      let targetAlarm: SharedAlarm | undefined;
      if (targetRoomId) {
        const detail = await api.getRoom(targetRoomId);
        targetAlarm = detail.alarms[0];
      } else {
        const created = await api.createRoom('7AM Wake Squad', 20);
        targetRoomId = created.id;
      }

      if (!targetAlarm) {
        targetAlarm = await api.createAlarm(targetRoomId, {
          title: '07:00 Morning Alarm',
          hour: 7,
          minute: 0,
          repeat_days: [1, 2, 3, 4, 5],
          timezone_mode: 'local_time',
          sound: 'apple_radar',
          fade_in_secs: 10,
          lock_window_minutes: 0,
          race_timeout_minutes: 15,
          wake_up_check_minutes: 5,
          missions: [
            { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 3 } },
            { id: newUuid(), config: { type: 'math_sprint', count: 2, difficulty: 'easy' } },
          ],
          loser_rule: { type: 'smart_group_size' },
          punishments: [
            {
              type: 'app_block',
              apps: [
                {
                  display_name: 'Instagram',
                  android_package: 'com.instagram.android',
                  ios_bundle_id: 'com.burbn.instagram',
                  category: 'Social',
                },
                {
                  display_name: 'TikTok',
                  android_package: 'com.zhiliaoapp.musically',
                  ios_bundle_id: 'com.zhiliaoapp.musically',
                  category: 'Social',
                },
              ],
              duration_mode: { mode: 'until_redemption' },
              redemption: { type: 'pose_exercise', exercise: 'pushups', target: 3 },
            },
          ],
        });
      }

      wsRef.current?.subscribeRoom(targetRoomId);
      const race = await api.simulateRace(targetRoomId, targetAlarm.id, botCount, 12);
      setRingingState({ race, alarm: targetAlarm });
      refreshData();
    } finally {
      setSimulating(false);
    }
  };

  const handleQuickCreateParty = async () => {
    if (!user) return;
    const created = await api.createRoom(`${user.display_name}'s Party`, 20);
    await refreshData();
    setSelectedRoomId(created.id);
    setTab('rooms');
  };

  const handleQuickJoinParty = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) throw new Error('Enter a 6-character party code');
    const joined = await api.joinRoom(clean);
    await refreshData();
    setSelectedRoomId(joined.id);
    setTab('rooms');
  };

  if (!token || !user) {
    return (
      <AuthScreen
        api={api}
        onAuthenticated={(tok, usr, joinedRoomId) => {
          setToken(tok);
          setUser(usr);
          AsyncStorage.setItem('wakerace_token', tok).catch(() => {});
          if (joinedRoomId) {
            setSelectedRoomId(joinedRoomId);
            setTab('rooms');
          }
        }}
      />
    );
  }

  if (ringingState) {
    return (
      <AlarmRingScreen
        alarm={ringingState.alarm}
        onDismiss={async () => {
          const current = ringingState;
          setRingingState(null);
          const updated = await api.dismissAlarm(current.race.id).catch(() => current.race);
          setLiveRaceState({ race: updated, alarm: current.alarm });
        }}
      />
    );
  }

  if (liveRaceState) {
    return (
      <LiveRaceScreen
        api={api}
        user={user}
        alarm={liveRaceState.alarm}
        race={liveRaceState.race}
        pendingPeerProof={pendingPeerProof}
        onClearPeerProof={() => setPendingPeerProof(null)}
        onFinishExit={() => {
          setLiveRaceState(null);
          refreshData();
        }}
        onGoToPenalties={() => {
          setLiveRaceState(null);
          setTab('penalties');
          refreshData();
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <FadeSlideView key={`${tab}-${selectedRoomId ?? 'root'}`} style={{ flex: 1 }}>
        {tab === 'home' && (
          <HomeScreen
            user={user}
            rooms={rooms}
            activePunishments={punishments}
            simulating={simulating}
            onCreateParty={handleQuickCreateParty}
            onJoinParty={handleQuickJoinParty}
            onSimulateRace={handleQuickSimulate}
            onOpenRooms={() => setTab('rooms')}
            onOpenRoom={(id) => {
              setSelectedRoomId(id);
              setTab('rooms');
            }}
            onOpenPunishments={() => setTab('penalties')}
          />
        )}

        {tab === 'rooms' &&
          (selectedRoomId ? (
            <RoomDetailScreen
              api={api}
              user={user}
              roomId={selectedRoomId}
              onBack={() => {
                setSelectedRoomId(null);
                refreshData();
              }}
              onOpenBuilder={(rid) => setBuilderRoomId(rid)}
              onRaceTriggered={(race, alarm) => {
                setRingingState({ race, alarm });
              }}
            />
          ) : (
            <RoomsScreen
              api={api}
              rooms={rooms}
              onRefresh={refreshData}
              onSelectRoom={(rid) => setSelectedRoomId(rid)}
            />
          ))}

        {tab === 'penalties' && (
          <PunishmentsScreen api={api} punishments={punishments} onRefresh={refreshData} />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            serverUrl={serverUrl}
            username={user?.username ?? ''}
            onSaveServerUrl={(u) => {
              setServerUrl(u);
              AsyncStorage.setItem('wakerace_server_url', u).catch(() => {});
            }}
            onSignOut={() => {
              setToken(null);
              setUser(null);
              AsyncStorage.removeItem('wakerace_token').catch(() => {});
            }}
          />
        )}
      </FadeSlideView>

      {/* Animated Gliding Bottom Nav Pill Dock */}
      <View style={styles.navDockWrap}>
        <SlidingTabBar
          variant="dock"
          activeKey={tab}
          onSelect={(key) => {
            setTab(key);
            if (key !== 'rooms') setSelectedRoomId(null);
          }}
          items={[
            {
              key: 'home',
              label: t.nav.home,
              renderIcon: (active) => (
                <Home size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
              ),
            },
            {
              key: 'rooms',
              label: t.nav.rooms,
              renderIcon: (active) => (
                <Users size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
              ),
            },
            {
              key: 'penalties',
              label: t.nav.punishments,
              badge: punishments.length > 0,
              renderIcon: (active) => (
                <ShieldAlert size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
              ),
            },
            {
              key: 'settings',
              label: t.nav.settings,
              renderIcon: (active) => (
                <Settings size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
              ),
            },
          ]}
        />
      </View>

      {builderRoomId && (
        <AlarmBuilderModal
          visible={!!builderRoomId}
          api={api}
          roomId={builderRoomId}
          onClose={() => setBuilderRoomId(null)}
          onSaved={() => {
            refreshData();
            const rid = builderRoomId;
            setSelectedRoomId(null);
            setTimeout(() => setSelectedRoomId(rid), 10);
          }}
        />
      )}
    </View>
  );
}

function AppContent() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    let viewport = document.querySelector('meta[name="viewport"]');
    if (!viewport) {
      viewport = document.createElement('meta');
      viewport.setAttribute('name', 'viewport');
      document.head.appendChild(viewport);
    }
    viewport.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'
    );
    const ensureMeta = (name: string, content: string) => {
      if (!document.querySelector(`meta[name="${name}"]`)) {
        const m = document.createElement('meta');
        m.setAttribute('name', name);
        m.setAttribute('content', content);
        document.head.appendChild(m);
      }
    };
    ensureMeta('apple-mobile-web-app-capable', 'yes');
    ensureMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');
    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      const link = document.createElement('link');
      link.setAttribute('rel', 'apple-touch-icon');
      link.setAttribute('href', './apple-touch-icon.png');
      document.head.appendChild(link);
    }
  }, []);

  const safeFramePadding: any =
    Platform.OS === 'web'
      ? {
          paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 8px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
        }
      : {
          paddingTop: Math.max(
            insets.top,
            Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 14
          ),
          paddingBottom: Math.max(insets.bottom, 10),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.phoneFrame, safeFramePadding]}>
        <TopographicBackdrop />
        <WakeRaceShell />
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AppContent />
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#04050A',
    alignItems: 'center',
  },
  phoneFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.bg,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  navDockWrap: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    paddingTop: 6,
    backgroundColor: 'transparent',
  },
});
