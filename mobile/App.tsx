import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlarmClock, Download, Home, Settings, ShieldAlert, Users } from 'lucide-react-native';
import { COLORS, UI } from './src/theme';
import { I18nProvider, useI18n } from './src/i18n';
import { ApiClient } from './src/lib/api';
import { APP_VERSION, AppUpdateInfo, checkForAppUpdate } from './src/lib/autoUpdater';
import { WakeRaceSocket } from './src/lib/ws';
import {
  cancelAlarm,
  consumePendingAlarmId,
  downloadAndInstallUpdate,
  getPermissionsStatus,
  scheduleAlarm,
  scheduleOneShotAlarm,
  startAppBlock,
  stopAlarmRinging,
  stopAppBlock,
} from './src/lib/nativeBlocker';
import {
  applySoloRaceOutcome,
  buildAlarmFromDailyDrop,
  buildLocalSoloRace,
  buildQuickChallengeAlarm,
  createDefaultDailyDropsConfig,
  ensureScheduledDailyDrops,
  loadAppMode,
  loadDailyDropsConfig,
  loadSoloAlarms,
  loadSoloProfile,
  loadSoloPunishments,
  markDailyDropTriggered,
  redeemSoloPunishment,
  saveAppMode,
  saveDailyDropsConfig,
  saveSoloAlarms,
  saveSoloProfile,
  SOLO_ROOM_ID,
} from './src/lib/soloStore';
import {
  ActivePunishment,
  DailyDropsConfig,
  MissionStep,
  newUuid,
  PhotoProofSubmission,
  PunishmentConfig,
  RaceSummary,
  RoomSummary,
  ScheduledDailyDrop,
  SharedAlarm,
  UserProfile,
} from './src/lib/types';
import { TopographicBackdrop } from './src/components/TopographicBackdrop';
import { FadeSlideView, SlidingTabBar, SpringButton } from './src/components/Motion';
import { PermissionsGateScreen } from './src/screens/PermissionsGateScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { SoloAlarmsScreen } from './src/screens/SoloAlarmsScreen';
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
  const [appMode, setAppMode] = useState<'auth' | 'solo' | 'online'>('auth');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [soloUser, setSoloUser] = useState<UserProfile | null>(null);
  const [soloAlarms, setSoloAlarms] = useState<SharedAlarm[]>([]);
  const [soloPunishments, setSoloPunishments] = useState<ActivePunishment[]>([]);
  const [dailyConfig, setDailyConfig] = useState<DailyDropsConfig>(() =>
    createDefaultDailyDropsConfig()
  );
  const [scheduledDrops, setScheduledDrops] = useState<ScheduledDailyDrop[]>([]);
  const [showSoloBuilder, setShowSoloBuilder] = useState(false);
  const [showOnlineSoloView, setShowOnlineSoloView] = useState(false);
  const [tab, setTab] = useState<'home' | 'rooms' | 'penalties' | 'settings'>('home');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [builderRoomId, setBuilderRoomId] = useState<string | null>(null);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [allAlarms, setAllAlarms] = useState<SharedAlarm[]>([]);
  const [punishments, setPunishments] = useState<ActivePunishment[]>([]);
  const [simulating, setSimulating] = useState(false);
  const [permissionsReady, setPermissionsReady] = useState(Platform.OS !== 'android');
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);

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
  const triggeredAlarmsRef = useRef<Set<string>>(new Set());

  const engageNativePunishments = async (items: ActivePunishment[]) => {
    for (const item of items) {
      if (item.config.type === 'phone_lockdown' && item.status === 'active') {
        const untilMs = item.expires_at ? new Date(item.expires_at).getTime() : 0;
        await startAppBlock(item.id, ['*'], untilMs, t.penalties.startRedemption);
      } else if (item.config.type === 'app_block' && item.status === 'active') {
        const pkgs = item.config.apps.map((a) => a.android_package);
        const untilMs = item.expires_at ? new Date(item.expires_at).getTime() : 0;
        await startAppBlock(item.id, pkgs, untilMs, t.penalties.startRedemption);
      }
    }
  };

  const syncDailyDropSchedule = async (cfg: DailyDropsConfig, forceReroll = false) => {
    const { drops, cancelledIds } = await ensureScheduledDailyDrops(cfg, new Date(), forceReroll);
    setScheduledDrops(drops);
    for (const oldId of cancelledIds) {
      await cancelAlarm(oldId).catch(() => {});
    }
    const nowMs = Date.now();
    for (const drop of drops) {
      if (!drop.triggered && drop.trigger_at_ms > nowMs) {
        await scheduleOneShotAlarm(
          drop.id,
          'WakeRace Daily Challenge',
          drop.trigger_at_ms,
          cfg.system_ringtone_uri
        ).catch(() => {});
      }
    }
  };

  const refreshSoloState = async () => {
    const [sp, sa, spuns, dcfg] = await Promise.all([
      loadSoloProfile(),
      loadSoloAlarms(),
      loadSoloPunishments(),
      loadDailyDropsConfig(),
    ]);
    setSoloUser(sp);
    setSoloAlarms(sa);
    setSoloPunishments(spuns);
    setDailyConfig(dcfg);
    for (const a of sa) {
      if (a.enabled) {
        scheduleAlarm(a.id, a.title, a.hour, a.minute, a.system_ringtone_uri).catch(() => {});
      }
    }
    await syncDailyDropSchedule(dcfg, false);
    await engageNativePunishments(spuns);
  };

  // Check mandatory Android permissions + available GitHub APK updates
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const verifyPerms = () => {
      getPermissionsStatus()
        .then((res) => {
          const ok =
            res.camera &&
            res.microphone &&
            res.notifications &&
            res.exactAlarm &&
            res.usageStats &&
            res.overlay;
          setPermissionsReady(ok);
        })
        .catch(() => {});
    };

    verifyPerms();
    checkForAppUpdate()
      .then((info) => {
        if (info?.available) setUpdateInfo(info);
      })
      .catch(() => {});

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') verifyPerms();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    refreshSoloState().catch(() => {});
    loadAppMode()
      .then((savedMode) => {
        if (savedMode === 'solo') setAppMode('solo');
      })
      .catch(() => {});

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
            setAppMode('online');
          } catch {
            AsyncStorage.removeItem('wakerace_token').catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, []);

  const refreshData = async () => {
    await refreshSoloState();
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

      // Sync all room alarms into foreground watcher + native Android AlarmManager
      const roomDetails = await Promise.all(r.map((rm) => api.getRoom(rm.id).catch(() => null)));
      const collectedAlarms: SharedAlarm[] = [];
      for (const det of roomDetails) {
        if (!det) continue;
        for (const a of det.alarms) {
          if (a.enabled) {
            collectedAlarms.push(a);
            scheduleAlarm(a.id, a.title, a.hour, a.minute, a.system_ringtone_uri).catch(() => {});
          }
        }
      }
      setAllAlarms(collectedAlarms);
      await engageNativePunishments(p);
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

  // Real-time alarm & daily-drop watcher + notification launch handler
  const combinedAlarms = useMemo(() => [...soloAlarms, ...allAlarms], [soloAlarms, allAlarms]);
  const activeProfile = appMode === 'online' ? (user ?? soloUser) : soloUser;

  useEffect(() => {
    if (Platform.OS !== 'android' || !activeProfile || appMode === 'auth') return;

    const checkPendingNotification = async () => {
      if (ringingState || liveRaceState) return;
      const pendingId = await consumePendingAlarmId();
      if (!pendingId) return;

      const matchedDrop = scheduledDrops.find((d) => d.id === pendingId);
      if (matchedDrop) {
        await markDailyDropTriggered(matchedDrop.id).then(setScheduledDrops).catch(() => {});
        const alarm = buildAlarmFromDailyDrop(matchedDrop, dailyConfig);
        const race = buildLocalSoloRace(alarm, activeProfile);
        setRingingState({ race, alarm });
        return;
      }

      const matchedAlarm = combinedAlarms.find((a) => a.id === pendingId);
      if (matchedAlarm) {
        if (matchedAlarm.is_local_solo || matchedAlarm.room_id === SOLO_ROOM_ID) {
          const race = buildLocalSoloRace(matchedAlarm, activeProfile);
          setRingingState({ race, alarm: matchedAlarm });
        } else if (token) {
          try {
            const race = await api.startRace(matchedAlarm.room_id, matchedAlarm.id);
            setRingingState({ race, alarm: matchedAlarm });
          } catch {}
        }
      }
    };

    void checkPendingNotification();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkPendingNotification();
    });
    return () => sub.remove();
  }, [appMode, activeProfile, combinedAlarms, scheduledDrops, dailyConfig, token, ringingState, liveRaceState]);

  useEffect(() => {
    if (appMode === 'auth' || !activeProfile) return;

    const tick = async () => {
      if (ringingState || liveRaceState) return;
      const now = new Date();
      const nowMs = now.getTime();
      const hh = now.getHours();
      const mm = now.getMinutes();
      const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${hh}:${mm}`;

      if (dailyConfig.enabled) {
        for (const drop of scheduledDrops) {
          if (!drop.triggered && nowMs >= drop.trigger_at_ms && nowMs - drop.trigger_at_ms < 600_000) {
            const nextDrops = await markDailyDropTriggered(drop.id);
            setScheduledDrops(nextDrops);
            const dropAlarm = buildAlarmFromDailyDrop(drop, dailyConfig);
            const race = buildLocalSoloRace(dropAlarm, activeProfile);
            setRingingState({ race, alarm: dropAlarm });
            return;
          }
        }
      }

      for (const alarm of combinedAlarms) {
        if (!alarm.enabled) continue;
        if (alarm.hour === hh && alarm.minute === mm) {
          const triggerKey = `${alarm.id}-${dayKey}`;
          if (triggeredAlarmsRef.current.has(triggerKey)) continue;
          triggeredAlarmsRef.current.add(triggerKey);

          if (alarm.is_local_solo || alarm.room_id === SOLO_ROOM_ID) {
            const race = buildLocalSoloRace(alarm, activeProfile);
            setRingingState({ race, alarm });
            break;
          } else if (token) {
            try {
              const race = await api.startRace(alarm.room_id, alarm.id);
              setRingingState({ race, alarm });
              break;
            } catch {}
          }
        }
      }
    };

    void tick();
    const id = setInterval(() => void tick(), 3000);
    return () => clearInterval(id);
  }, [
    appMode,
    activeProfile,
    token,
    combinedAlarms,
    scheduledDrops,
    dailyConfig,
    ringingState,
    liveRaceState,
  ]);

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

  const handleEnterSoloMode = async (displayName: string) => {
    const existing = await loadSoloProfile(displayName);
    const updated =
      displayName.trim() && existing.display_name !== displayName.trim()
        ? { ...existing, display_name: displayName.trim() }
        : existing;
    await saveSoloProfile(updated);
    setSoloUser(updated);
    await saveAppMode('solo');
    setAppMode('solo');
    setTab('home');
    await refreshSoloState();
  };

  const handleSaveLocalSoloAlarm = async (alarm: SharedAlarm) => {
    const next = [...soloAlarms, alarm];
    setSoloAlarms(next);
    await saveSoloAlarms(next);
  };

  const handleToggleSoloAlarm = async (alarmId: string) => {
    const next = soloAlarms.map((a) => (a.id === alarmId ? { ...a, enabled: !a.enabled } : a));
    setSoloAlarms(next);
    await saveSoloAlarms(next);
    const target = next.find((a) => a.id === alarmId);
    if (target) {
      if (target.enabled) {
        await scheduleAlarm(
          target.id,
          target.title,
          target.hour,
          target.minute,
          target.system_ringtone_uri
        ).catch(() => {});
      } else {
        await cancelAlarm(target.id).catch(() => {});
      }
    }
  };

  const handleDeleteSoloAlarm = async (alarmId: string) => {
    const next = soloAlarms.filter((a) => a.id !== alarmId);
    setSoloAlarms(next);
    await saveSoloAlarms(next);
    await cancelAlarm(alarmId).catch(() => {});
  };

  const handleTriggerSoloNow = (alarm: SharedAlarm) => {
    const runner = activeProfile ?? soloUser;
    if (!runner) return;
    const race = buildLocalSoloRace(alarm, runner);
    setRingingState({ race, alarm });
  };

  const handleStartQuickChallenge = (
    missions: MissionStep[],
    quickPunishments: PunishmentConfig[]
  ) => {
    const runner = activeProfile ?? soloUser;
    if (!runner) return;
    const alarm = buildQuickChallengeAlarm(missions, quickPunishments, 15);
    const race = buildLocalSoloRace(alarm, runner);
    setLiveRaceState({ race, alarm });
  };

  const handleUpdateDailyDrops = async (nextCfg: DailyDropsConfig, forceReroll = false) => {
    setDailyConfig(nextCfg);
    await saveDailyDropsConfig(nextCfg);
    await syncDailyDropSchedule(nextCfg, forceReroll);
  };

  const handleRerollDailyDrops = async () => {
    const nextCfg = dailyConfig.enabled ? dailyConfig : { ...dailyConfig, enabled: true };
    setDailyConfig(nextCfg);
    await saveDailyDropsConfig(nextCfg);
    await syncDailyDropSchedule(nextCfg, true);
  };

  const handleTestDropNow = () => {
    const runner = activeProfile ?? soloUser;
    if (!runner) return;
    const picked =
      dailyConfig.mode === 'all_missions'
        ? dailyConfig.missions
        : [
            dailyConfig.missions[
              Math.floor(Math.random() * Math.max(1, dailyConfig.missions.length))
            ] ?? {
              id: newUuid(),
              config: { type: 'pose_exercise' as const, exercise: 'pushups' as const, target: 10 },
            },
          ];
    const now = new Date();
    const dropAlarm = buildAlarmFromDailyDrop(
      {
        id: `drop-test-${newUuid()}`,
        date_key: 'test',
        trigger_at_ms: now.getTime(),
        hour: now.getHours(),
        minute: now.getMinutes(),
        missions: picked,
        triggered: true,
      },
      dailyConfig
    );
    const race = buildLocalSoloRace(dropAlarm, runner);
    setRingingState({ race, alarm: dropAlarm });
  };

  const mergedPunishments = useMemo(
    () => (appMode === 'online' ? [...soloPunishments, ...punishments] : soloPunishments),
    [appMode, soloPunishments, punishments]
  );

  if (!permissionsReady) {
    return <PermissionsGateScreen onAllGranted={() => setPermissionsReady(true)} />;
  }

  if (appMode === 'auth' || (appMode === 'online' && (!token || !user))) {
    return (
      <AuthScreen
        api={api}
        onAuthenticated={(tok, usr, joinedRoomId) => {
          setToken(tok);
          setUser(usr);
          setAppMode('online');
          saveAppMode('online').catch(() => {});
          AsyncStorage.setItem('wakerace_token', tok).catch(() => {});
          if (joinedRoomId) {
            setSelectedRoomId(joinedRoomId);
            setTab('rooms');
          }
        }}
        onEnterSoloMode={handleEnterSoloMode}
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
          await stopAlarmRinging().catch(() => {});
          const isSolo =
            current.alarm.is_local_solo || current.alarm.room_id === SOLO_ROOM_ID;
          const updated = isSolo
            ? current.race
            : await api.dismissAlarm(current.race.id).catch(() => current.race);
          setLiveRaceState({ race: updated, alarm: current.alarm });
        }}
      />
    );
  }

  if (liveRaceState && activeProfile) {
    const isOfflineSoloRace =
      !!liveRaceState.alarm.is_local_solo || liveRaceState.alarm.room_id === SOLO_ROOM_ID;
    return (
      <LiveRaceScreen
        api={api}
        user={activeProfile}
        alarm={liveRaceState.alarm}
        race={liveRaceState.race}
        offlineSolo={isOfflineSoloRace}
        onLocalComplete={async () => {
          const res = await applySoloRaceOutcome(
            liveRaceState.alarm,
            soloUser ?? activeProfile,
            'completed'
          );
          setSoloUser(res.user);
        }}
        onLocalForfeit={async () => {
          const res = await applySoloRaceOutcome(
            liveRaceState.alarm,
            soloUser ?? activeProfile,
            'forfeit'
          );
          setSoloUser(res.user);
          const refreshed = await loadSoloPunishments();
          setSoloPunishments(refreshed);
          await engageNativePunishments(res.newPunishments);
        }}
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

  const navItems =
    appMode === 'solo'
      ? [
          {
            key: 'home' as const,
            label: t.solo.soloBadge,
            renderIcon: (active: boolean) => (
              <AlarmClock size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
          {
            key: 'penalties' as const,
            label: t.nav.punishments,
            badge: mergedPunishments.length > 0,
            renderIcon: (active: boolean) => (
              <ShieldAlert size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
          {
            key: 'settings' as const,
            label: t.nav.settings,
            renderIcon: (active: boolean) => (
              <Settings size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
        ]
      : [
          {
            key: 'home' as const,
            label: t.nav.home,
            renderIcon: (active: boolean) => (
              <Home size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
          {
            key: 'rooms' as const,
            label: t.nav.rooms,
            renderIcon: (active: boolean) => (
              <Users size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
          {
            key: 'penalties' as const,
            label: t.nav.punishments,
            badge: mergedPunishments.length > 0,
            renderIcon: (active: boolean) => (
              <ShieldAlert size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
          {
            key: 'settings' as const,
            label: t.nav.settings,
            renderIcon: (active: boolean) => (
              <Settings size={19} color={active ? '#FFFFFF' : COLORS.textMuted} />
            ),
          },
        ];

  return (
    <View style={{ flex: 1 }}>
      <FadeSlideView key={`${appMode}-${tab}-${selectedRoomId ?? 'root'}-${showOnlineSoloView ? 'solo' : 'main'}`} style={{ flex: 1 }}>
        {tab === 'home' &&
          (appMode === 'solo' || showOnlineSoloView ? (
            <View style={{ flex: 1 }}>
              {appMode === 'online' && showOnlineSoloView && (
                <View style={{ paddingHorizontal: 18, paddingTop: 8 }}>
                  <SpringButton
                    style={[UI.pill, { alignSelf: 'flex-start' }]}
                    onPress={() => setShowOnlineSoloView(false)}
                  >
                    <Text style={{ color: COLORS.mint, fontSize: 12, fontWeight: '800' }}>
                      ← {t.race.backHome}
                    </Text>
                  </SpringButton>
                </View>
              )}
              <SoloAlarmsScreen
                user={soloUser ?? activeProfile!}
                alarms={soloAlarms}
                activePunishments={mergedPunishments}
                dailyConfig={dailyConfig}
                scheduledDrops={scheduledDrops}
                isOfflineMode={appMode === 'solo'}
                onOpenBuilder={() => setShowSoloBuilder(true)}
                onToggleAlarm={handleToggleSoloAlarm}
                onDeleteAlarm={handleDeleteSoloAlarm}
                onTriggerAlarmNow={handleTriggerSoloNow}
                onStartQuickChallenge={handleStartQuickChallenge}
                onUpdateDailyDrops={handleUpdateDailyDrops}
                onRerollDailyDrops={handleRerollDailyDrops}
                onTestDropNow={handleTestDropNow}
                onOpenPunishments={() => setTab('penalties')}
                onSwitchOnline={() => {
                  saveAppMode(null).catch(() => {});
                  setAppMode('auth');
                }}
              />
            </View>
          ) : (
            <HomeScreen
              user={user!}
              rooms={rooms}
              activePunishments={mergedPunishments}
              soloAlarmCount={soloAlarms.length}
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
              onOpenSoloAlarms={() => setShowOnlineSoloView(true)}
            />
          ))}

        {appMode === 'online' &&
          tab === 'rooms' &&
          (selectedRoomId ? (
            <RoomDetailScreen
              api={api}
              user={user!}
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
          <PunishmentsScreen
            api={api}
            punishments={mergedPunishments}
            onRedeemLocal={async (punishmentId) => {
              const remaining = await redeemSoloPunishment(punishmentId);
              setSoloPunishments(remaining);
            }}
            onRefresh={refreshData}
          />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            serverUrl={serverUrl}
            username={activeProfile?.username ?? 'solo_racer'}
            isOfflineMode={appMode === 'solo'}
            onSaveServerUrl={(u) => {
              setServerUrl(u);
              AsyncStorage.setItem('wakerace_server_url', u).catch(() => {});
            }}
            onSignOut={() => {
              setToken(null);
              setUser(null);
              saveAppMode(null).catch(() => {});
              setAppMode('auth');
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
            if (key !== 'home') setShowOnlineSoloView(false);
          }}
          items={navItems}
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

      {showSoloBuilder && (
        <AlarmBuilderModal
          visible={showSoloBuilder}
          roomId={SOLO_ROOM_ID}
          localSoloMode
          onSaveLocalAlarm={handleSaveLocalSoloAlarm}
          onClose={() => setShowSoloBuilder(false)}
          onSaved={() => {
            refreshSoloState().catch(() => {});
          }}
        />
      )}

      {updateInfo && (
        <Modal visible transparent animationType="fade">
          <View style={styles.updateBackdrop}>
            <View style={styles.updateCard}>
              <View style={styles.updateIconWrap}>
                <Download size={26} color={COLORS.mint} />
              </View>
              <View style={styles.updateVersionPill}>
                <Text style={styles.updateVersionText}>
                  v{APP_VERSION} → v{updateInfo.version}
                </Text>
              </View>
              <Text style={styles.updateTitle}>{t.update.availableTitle}</Text>
              <Text style={styles.updateDesc}>{t.update.availableDesc}</Text>
              <View style={styles.updateActions}>
                <SpringButton
                  style={[UI.mintBtn, { width: '100%' }]}
                  disabled={downloadingUpdate}
                  onPress={async () => {
                    if (!updateInfo.apkUrl) {
                      Linking.openURL(updateInfo.releaseUrl).catch(() => {});
                      return;
                    }
                    setDownloadingUpdate(true);
                    const started = await downloadAndInstallUpdate(updateInfo.apkUrl);
                    setDownloadingUpdate(false);
                    if (!started) {
                      Linking.openURL(updateInfo.apkUrl).catch(() => {});
                    }
                  }}
                >
                  {downloadingUpdate ? (
                    <ActivityIndicator color="#041A13" />
                  ) : (
                    <Text style={UI.mintBtnText}>{t.update.installBtn}</Text>
                  )}
                </SpringButton>
                <SpringButton
                  style={[styles.updateLaterBtn, { width: '100%' }]}
                  onPress={() => setUpdateInfo(null)}
                >
                  <Text style={styles.updateLaterText}>{t.update.laterBtn}</Text>
                </SpringButton>
              </View>
            </View>
          </View>
        </Modal>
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
  updateBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 14, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  updateCard: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: '#111629',
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: 'rgba(46, 229, 181, 0.35)',
    padding: 24,
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
  },
  updateIconWrap: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: 'rgba(46, 229, 181, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(46, 229, 181, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  updateVersionPill: {
    backgroundColor: 'rgba(124, 92, 255, 0.18)',
    borderColor: 'rgba(124, 92, 255, 0.42)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  updateVersionText: {
    color: COLORS.violet,
    fontSize: 12,
    fontWeight: '800',
  },
  updateTitle: { color: COLORS.text, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  updateDesc: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  updateActions: { width: '100%', gap: 10, marginTop: 6 },
  updateLaterBtn: {
    backgroundColor: '#1A213B',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateLaterText: { color: COLORS.textMuted, fontSize: 14, fontWeight: '700' },
});
