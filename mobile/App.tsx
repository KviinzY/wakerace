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
import {
  AlarmClock,
  Award,
  Download,
  ExternalLink,
  Flame,
  Home,
  RefreshCw,
  Settings,
  ShieldAlert,
  Swords,
  Users,
  X,
} from 'lucide-react-native';
import { COLORS, UI } from './src/theme';
import { I18nProvider, useI18n } from './src/i18n';
import { loadCoachAudioPref } from './src/lib/alarmAudio';
import { findNextAlarmOccurrence } from './src/lib/alarmTime';
import { ApiClient } from './src/lib/api';
import { APP_VERSION, AppUpdateInfo, checkForAppUpdate } from './src/lib/autoUpdater';
import { formatMissionLabel } from './src/lib/missionLabels';
import { WakeRaceSocket } from './src/lib/ws';
import {
  cancelAlarm,
  cancelAllAlarms,
  clearBackgroundSession,
  consumePendingAlarmId,
  consumePendingOpenTab,
  downloadAndInstallUpdate,
  getActiveRingingAlarm,
  getPermissionsStatus,
  pruneScheduledAlarms,
  scheduleAlarm,
  scheduleOneShotAlarm,
  showDareNotification,
  startAppBlock,
  stopAlarmRinging,
  stopAppBlock,
  syncBackgroundSession,
} from './src/lib/nativeBlocker';
import {
  applySoloRaceOutcome,
  buildAlarmFromDailyDrop,
  buildLocalSoloRace,
  buildQuickChallengeAlarm,
  createDefaultDailyDropsConfig,
  createDefaultSoloProfile,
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
  FriendChallenge,
  FriendsHubResponse,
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
import {
  computeDailyQuests,
  computeDayGrade,
  computeDayReps,
  computeUnlockedBadges,
  computeWeeklySyncPayload,
  computeXpAndRank,
  createEmptyRecapState,
  createEmptyRecord,
  formatLocalDateKey,
  loadRecapState,
  RecapState,
  recordChallengeFailure,
  recordMissionCompletion,
} from './src/lib/recapStore';
import { TopographicBackdrop } from './src/components/TopographicBackdrop';
import { FadeSlideView, SlidingTabBar, SpringButton } from './src/components/Motion';
import { PermissionsGateScreen } from './src/screens/PermissionsGateScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { SoloAlarmsScreen } from './src/screens/SoloAlarmsScreen';
import { DailyRecapScreen } from './src/screens/DailyRecapScreen';
import { FriendsScreen } from './src/screens/FriendsScreen';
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
  const [soloInitialTab, setSoloInitialTab] = useState<'alarms' | 'quick' | 'daily'>('alarms');
  const [showOnlineRecap, setShowOnlineRecap] = useState(false);
  const [tab, setTab] = useState<'home' | 'recap' | 'friends' | 'rooms' | 'penalties' | 'settings'>('home');
  const [friendsInitialSubTab, setFriendsInitialSubTab] = useState<'friends' | 'challenges' | 'feed' | 'weekly'>('friends');
  const [friendsNotice, setFriendsNotice] = useState<string | null>(null);
  const [pendingFriendInviteCode, setPendingFriendInviteCode] = useState<string | null>(null);
  const [incomingToast, setIncomingToast] = useState<{
    title: string;
    body: string;
    openTab: 'dares' | 'friends' | 'penalties';
    challenge?: FriendChallenge;
  } | null>(null);
  const notifiedDareKeysRef = useRef<Set<string>>(new Set());
  const hubHydratedOnceRef = useRef(false);
  const [recap, setRecap] = useState<RecapState>(() => createEmptyRecapState());
  const [friendsHub, setFriendsHub] = useState<FriendsHubResponse | null>(null);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [builderRoomId, setBuilderRoomId] = useState<string | null>(null);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [allAlarms, setAllAlarms] = useState<SharedAlarm[]>([]);
  const [punishments, setPunishments] = useState<ActivePunishment[]>([]);
  const [simulating, setSimulating] = useState(false);
  const [permissionsReady, setPermissionsReady] = useState(Platform.OS !== 'android');
  const [soloStateLoaded, setSoloStateLoaded] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [ringingState, setRingingState] = useState<{
    race: RaceSummary;
    alarm: SharedAlarm;
    isFallbackOrphan?: boolean;
  } | null>(null);
  const [liveRaceState, setLiveRaceState] = useState<{
    race: RaceSummary;
    alarm: SharedAlarm;
    friendChallenge?: FriendChallenge;
  } | null>(null);
  const [pendingPeerProof, setPendingPeerProof] = useState<PhotoProofSubmission | null>(null);
  const [wakeCheckModal, setWakeCheckModal] = useState<{
    alarm: SharedAlarm;
    secondsLeft: number;
  } | null>(null);
  const wakeCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const refreshSoloState = async (skipPrune = false) => {
    try {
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
      const validIds: string[] = [];
      for (const a of sa) {
        if (a.enabled) {
          validIds.push(a.id);
          scheduleAlarm(
            a.id,
            a.title,
            a.hour,
            a.minute,
            a.system_ringtone_uri,
            a.repeat_days
          ).catch(() => {});
        }
      }
      const { drops, cancelledIds } = await ensureScheduledDailyDrops(dcfg, new Date(), false);
      setScheduledDrops(drops);
      for (const oldId of cancelledIds) {
        await cancelAlarm(oldId).catch(() => {});
      }
      const nowMs = Date.now();
      for (const drop of drops) {
        if (!drop.triggered && drop.trigger_at_ms > nowMs) {
          validIds.push(drop.id);
          await scheduleOneShotAlarm(
            drop.id,
            'WakeRace Daily Challenge',
            drop.trigger_at_ms,
            dcfg.system_ringtone_uri
          ).catch(() => {});
        }
      }
      if (!skipPrune && !token) {
        await pruneScheduledAlarms(validIds).catch(() => {});
      }
      await engageNativePunishments(spuns);
      return { validSoloIds: validIds };
    } finally {
      setSoloStateLoaded(true);
    }
  };

  // Check mandatory Android permissions + forced GitHub APK update on launch & resume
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

    const verifyUpdate = () => {
      checkForAppUpdate()
        .then((info) => {
          setUpdateInfo(info?.available ? info : null);
        })
        .catch(() => {});
    };

    verifyPerms();
    verifyUpdate();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        verifyPerms();
        verifyUpdate();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    refreshSoloState().catch(() => {});
    loadRecapState().then(setRecap).catch(() => {});
    loadCoachAudioPref().catch(() => {});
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

  const syncStatsToServer = async (
    nextRecap: RecapState,
    eventSummary?: string,
    eventKind?: string,
    eventReps?: number
  ) => {
    if (!token) return;
    const payload = computeWeeklySyncPayload(nextRecap);
    await api
      .syncStats({
        ...payload,
        ...(eventSummary ? { event_summary: eventSummary, event_kind: eventKind, event_reps: eventReps } : {}),
      })
      .catch(() => {});
  };

  const notifyIncomingDares = (hub: FriendsHubResponse, currentUserId: string, emitToast: boolean) => {
    const actionable = hub.challenges.filter((c) => {
      if (c.status === 'active') {
        if (c.kind === 'live_duel') {
          const iDone =
            (c.sender_id === currentUserId && c.sender_elapsed_ms != null) ||
            (c.recipient_id === currentUserId && c.recipient_elapsed_ms != null);
          return !iDone;
        }
        return c.recipient_id === currentUserId;
      }
      return (
        (c.status === 'pending_offer' || c.status === 'counter_offered') &&
        c.turn_user_id === currentUserId
      );
    });

    for (const ch of actionable) {
      const key = `ch:${ch.id}:${ch.status}`;
      if (notifiedDareKeysRef.current.has(key)) continue;
      notifiedDareKeysRef.current.add(key);

      const missionLabel = formatMissionLabel(ch.mission.config, t);
      const isMandatory = ch.kind === 'mandatory_daily' || ch.kind === 'uno_reverse';
      const title =
        ch.kind === 'mandatory_daily'
          ? `🔥 MANDATORY DARE from ${ch.sender_name}!`
          : ch.kind === 'uno_reverse'
            ? `⚡ UNO REVERSE from ${ch.sender_name}!`
            : ch.kind === 'live_duel'
              ? `⚔️ 1v1 LIVE DUEL from ${ch.sender_name}!`
              : `⚡ Dare Offer from ${ch.sender_name}`;
      const body = isMandatory
        ? `${missionLabel} · Finish within ${ch.deadline_minutes}m or apps get locked!`
        : `${missionLabel} (${ch.deadline_minutes}m deadline)`;

      if (emitToast || isMandatory) {
        showDareNotification(key, title, body, 'dares').catch(() => {});
        setIncomingToast({ title, body, openTab: 'dares', challenge: ch });
      }
    }

    for (const req of hub.incoming_requests) {
      const key = `req:${req.id}`;
      if (notifiedDareKeysRef.current.has(key)) continue;
      notifiedDareKeysRef.current.add(key);
      if (emitToast) {
        const title = `👋 Friend Request from ${req.from_display_name}`;
        const body = `Tap to accept @${req.from_username} and start sending dares.`;
        showDareNotification(key, title, body, 'friends').catch(() => {});
        setIncomingToast({ title, body, openTab: 'friends' });
      }
    }
  };

  const refreshFriendsHub = async (emitToast = true) => {
    if (!token) return;
    setFriendsLoading(true);
    try {
      const hub = await api.getFriendsHub();
      setFriendsHub(hub);
      if (user) {
        notifyIncomingDares(hub, user.id, emitToast && hubHydratedOnceRef.current);
        hubHydratedOnceRef.current = true;
      }
    } catch {} finally {
      setFriendsLoading(false);
    }
  };

  const refreshData = async () => {
    const soloRes = await refreshSoloState(true);
    const validIds = [...(soloRes?.validSoloIds ?? [])];
    if (!token) {
      await pruneScheduledAlarms(validIds).catch(() => {});
      return;
    }
    try {
      const [r, p, me, hub] = await Promise.all([
        api.listRooms(),
        api.getActivePunishments(),
        api.me(),
        api.getFriendsHub().catch(() => null),
      ]);
      setRooms(r);
      setPunishments(p);
      setUser(me);
      if (hub) {
        setFriendsHub(hub);
        notifyIncomingDares(hub, me.id, hubHydratedOnceRef.current);
        hubHydratedOnceRef.current = true;
      }

      // Sync all room alarms into foreground watcher + native Android AlarmManager
      const roomDetails = await Promise.all(r.map((rm) => api.getRoom(rm.id).catch(() => null)));
      const collectedAlarms: SharedAlarm[] = [];
      for (const det of roomDetails) {
        if (!det) continue;
        for (const a of det.alarms) {
          if (a.enabled) {
            collectedAlarms.push(a);
            validIds.push(a.id);
            scheduleAlarm(
              a.id,
              a.title,
              a.hour,
              a.minute,
              a.system_ringtone_uri,
              a.repeat_days
            ).catch(() => {});
          }
        }
      }
      setAllAlarms(collectedAlarms);
      await pruneScheduledAlarms(validIds).catch(() => {});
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
      } else if (
        ev.type === 'friend_request_received' ||
        ev.type === 'friend_challenge_updated' ||
        ev.type === 'activity_feed_updated'
      ) {
        refreshFriendsHub().catch(() => {});
      }
    });
    wsRef.current = sock;

    // Sync credentials to native Android background DareCheckReceiver so notifications &
    // punishment locks fire even when WakeRace is closed/in background!
    syncBackgroundSession(serverUrl, token, user.id).catch(() => {});

    // 25s foreground safety poll in case WebSocket briefly drops on mobile networks
    const pollId = setInterval(() => {
      refreshData().catch(() => {});
    }, 25_000);

    return () => {
      clearInterval(pollId);
      sock.close();
    };
  }, [token, serverUrl, user?.id]);

  // Parse incoming Friend Invite Links (?addFriend=CODE on Web or wakerace://add-friend/CODE)
  useEffect(() => {
    const extractFriendCode = (rawUrl: string | null | undefined): string | null => {
      if (!rawUrl) return null;
      const m = rawUrl.match(/(?:addFriend=|add-friend\/)([A-Za-z0-9_-]{3,24})/i);
      return m ? decodeURIComponent(m[1]).trim() : null;
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const code = extractFriendCode(window.location.href);
      if (code) {
        setPendingFriendInviteCode(code);
        try {
          const u = new URL(window.location.href);
          u.searchParams.delete('addFriend');
          window.history.replaceState({}, '', u.toString());
        } catch {}
      }
    } else {
      Linking.getInitialURL()
        .then((u) => {
          const code = extractFriendCode(u);
          if (code) setPendingFriendInviteCode(code);
        })
        .catch(() => {});
      const sub = Linking.addEventListener('url', (ev) => {
        const code = extractFriendCode(ev.url);
        if (code) setPendingFriendInviteCode(code);
      });
      return () => sub.remove();
    }
  }, []);

  // Automatically send friend request once signed in with a pending invite link
  useEffect(() => {
    if (!pendingFriendInviteCode || !token || !user || appMode !== 'online') return;
    const code = pendingFriendInviteCode;
    setPendingFriendInviteCode(null);
    if (code.toUpperCase() === (user.friend_code || '').toUpperCase()) return;
    api
      .sendFriendRequest(code)
      .then(() => {
        setFriendsNotice(t.friends.friendAddedFromLink);
        setFriendsInitialSubTab('friends');
        setTab('friends');
        refreshFriendsHub(false).catch(() => {});
      })
      .catch((e: any) => {
        setFriendsNotice(e?.message || t.friends.friendAddedFromLink);
        setFriendsInitialSubTab('friends');
        setTab('friends');
      });
  }, [pendingFriendInviteCode, token, user, appMode]);

  // Open Friends -> Dares or Penalties directly when launched from a Dare phone notification
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const checkOpenTab = () => {
      consumePendingOpenTab()
        .then((target) => {
          if (!target) return;
          if (target === 'dares') {
            setFriendsInitialSubTab('challenges');
            setTab('friends');
            refreshFriendsHub(false).catch(() => {});
          } else if (target === 'friends') {
            setFriendsInitialSubTab('friends');
            setTab('friends');
            refreshFriendsHub(false).catch(() => {});
          } else if (target === 'penalties') {
            setTab('penalties');
            refreshData().catch(() => {});
          }
        })
        .catch(() => {});
    };
    checkOpenTab();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') checkOpenTab();
    });
    return () => sub.remove();
  }, [token]);

  // Real-time alarm & daily-drop watcher + native live ringing sync (with orphan failsafe)
  const combinedAlarms = useMemo(() => [...soloAlarms, ...allAlarms], [soloAlarms, allAlarms]);
  const activeProfile = appMode === 'online' ? (user ?? soloUser) : soloUser;

  useEffect(() => {
    if (Platform.OS !== 'android' || !soloStateLoaded) return;

    const syncNativeRinging = async () => {
      if (ringingState || liveRaceState) return;

      const nativeRinging = await getActiveRingingAlarm();
      const pendingId = await consumePendingAlarmId();
      const targetId = nativeRinging?.alarmId || pendingId;
      if (!nativeRinging && !targetId) return;

      const runner = activeProfile ?? soloUser ?? createDefaultSoloProfile();

      if (targetId) {
        const matchedDrop = scheduledDrops.find((d) => d.id === targetId);
        if (matchedDrop) {
          await markDailyDropTriggered(matchedDrop.id).then(setScheduledDrops).catch(() => {});
          const alarm = buildAlarmFromDailyDrop(matchedDrop, dailyConfig);
          const race = buildLocalSoloRace(alarm, runner);
          setRingingState({ race, alarm });
          return;
        }

        const matchedAlarm = combinedAlarms.find((a) => a.id === targetId);
        if (matchedAlarm) {
          if (matchedAlarm.is_local_solo || matchedAlarm.room_id === SOLO_ROOM_ID) {
            const race = buildLocalSoloRace(matchedAlarm, runner);
            setRingingState({ race, alarm: matchedAlarm });
          } else if (token) {
            try {
              const race = await api.startRace(matchedAlarm.room_id, matchedAlarm.id);
              setRingingState({ race, alarm: matchedAlarm });
            } catch {
              const race = buildLocalSoloRace(matchedAlarm, runner);
              setRingingState({ race, alarm: matchedAlarm });
            }
          } else {
            const race = buildLocalSoloRace(matchedAlarm, runner);
            setRingingState({ race, alarm: matchedAlarm });
          }
          return;
        }
      }

      if (nativeRinging?.isRinging) {
        const now = new Date();
        const fallbackAlarm: SharedAlarm = {
          id: targetId || `orphan-${now.getTime()}`,
          room_id: SOLO_ROOM_ID,
          title: nativeRinging.title || 'WakeRace Alarm',
          hour: now.getHours(),
          minute: now.getMinutes(),
          repeat_days: [],
          timezone_mode: 'local_time',
          enabled: false,
          sound: 'apple_radar',
          system_ringtone_uri: nativeRinging.ringtoneUri || 'default',
          system_ringtone_title: 'Phone Alarm',
          is_local_solo: true,
          fade_in_secs: 0,
          lock_window_minutes: 0,
          race_timeout_minutes: 15,
          wake_up_check_minutes: null,
          missions: [
            { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
          ],
          loser_rule: { type: 'dnf_only' },
          punishments: [],
          created_at: now.toISOString(),
        };
        const race = buildLocalSoloRace(fallbackAlarm, runner);
        setRingingState({ race, alarm: fallbackAlarm, isFallbackOrphan: true });
        return;
      }

      await stopAlarmRinging().catch(() => {});
    };

    void syncNativeRinging();
    const pollId = setInterval(() => void syncNativeRinging(), 1500);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNativeRinging();
    });
    return () => {
      clearInterval(pollId);
      sub.remove();
    };
  }, [
    soloStateLoaded,
    activeProfile,
    soloUser,
    combinedAlarms,
    scheduledDrops,
    dailyConfig,
    token,
    ringingState,
    liveRaceState,
  ]);

  useEffect(() => {
    if (appMode === 'auth' || !activeProfile) return;

    const tick = async () => {
      if (ringingState || liveRaceState) return;
      const now = new Date();
      const nowMs = now.getTime();
      const hh = now.getHours();
      const mm = now.getMinutes();
      const weekday = now.getDay();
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
        if (alarm.repeat_days && alarm.repeat_days.length > 0 && !alarm.repeat_days.includes(weekday)) {
          continue;
        }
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
          target.system_ringtone_uri,
          target.repeat_days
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

  const urgentFriendChallenges = useMemo(() => {
    if (!user || !friendsHub) return [];
    const list = friendsHub.challenges.filter((c) => {
      if (c.status === 'active') {
        if (c.kind === 'live_duel') {
          const iDone =
            (c.sender_id === user.id && c.sender_elapsed_ms != null) ||
            (c.recipient_id === user.id && c.recipient_elapsed_ms != null);
          return !iDone;
        }
        return c.recipient_id === user.id;
      }
      return (
        (c.status === 'pending_offer' || c.status === 'counter_offered') &&
        c.turn_user_id === user.id
      );
    });
    return list.sort((a, b) => {
      const aScore = a.status === 'active' ? 0 : 1;
      const bScore = b.status === 'active' ? 0 : 1;
      return aScore - bScore;
    });
  }, [user, friendsHub]);

  const handleEmergencyStopAlarms = async () => {
    setRingingState(null);
    setWakeCheckModal(null);
    if (wakeCheckTimerRef.current) {
      clearTimeout(wakeCheckTimerRef.current);
      wakeCheckTimerRef.current = null;
    }
    await stopAlarmRinging().catch(() => {});
    await cancelAllAlarms().catch(() => {});
    await refreshData();
  };

  const scheduleWakeUpCheck = (alarm: SharedAlarm) => {
    const mins = alarm.wake_up_check_minutes;
    if (!mins || mins <= 0) return;
    if (wakeCheckTimerRef.current) clearTimeout(wakeCheckTimerRef.current);
    wakeCheckTimerRef.current = setTimeout(() => {
      setWakeCheckModal({ alarm, secondsLeft: 60 });
    }, mins * 60_000);
  };

  useEffect(() => {
    if (!wakeCheckModal) return;
    const id = setInterval(() => {
      setWakeCheckModal((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) {
          const runner = activeProfile ?? soloUser ?? createDefaultSoloProfile();
          const reRace = buildLocalSoloRace(prev.alarm, runner);
          setRingingState({ race: reRace, alarm: prev.alarm });
          return null;
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [!!wakeCheckModal, activeProfile, soloUser]);

  const handleStartFriendChallenge = (ch: FriendChallenge) => {
    const runner = activeProfile ?? soloUser ?? createDefaultSoloProfile();
    const challengeAlarm: SharedAlarm = {
      id: ch.id,
      room_id: SOLO_ROOM_ID,
      title:
        ch.kind === 'live_duel'
          ? `1v1 Duel vs ${ch.sender_id === runner.id ? ch.recipient_name : ch.sender_name}`
          : `Dare from ${ch.sender_name}`,
      hour: new Date().getHours(),
      minute: new Date().getMinutes(),
      repeat_days: [],
      timezone_mode: 'local_time',
      enabled: false,
      sound: 'apple_radar',
      is_local_solo: true,
      fade_in_secs: 0,
      lock_window_minutes: 0,
      race_timeout_minutes: ch.deadline_minutes || 30,
      wake_up_check_minutes: null,
      missions: [ch.mission],
      loser_rule: { type: 'dnf_only' },
      punishments: [ch.punishment],
      created_at: ch.created_at,
    };
    const race = buildLocalSoloRace(challengeAlarm, runner);
    setLiveRaceState({ race, alarm: challengeAlarm, friendChallenge: ch });
  };

  if (ringingState) {
    return (
      <AlarmRingScreen
        alarm={ringingState.alarm}
        isFallbackOrphan={ringingState.isFallbackOrphan}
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
        onSilenceOnly={async () => {
          const targetId = ringingState.alarm.id;
          setRingingState(null);
          await stopAlarmRinging().catch(() => {});
          if (targetId) {
            await cancelAlarm(targetId).catch(() => {});
          }
        }}
      />
    );
  }

  const raceRunnerProfile = activeProfile ?? soloUser ?? createDefaultSoloProfile();
  if (liveRaceState) {
    const isOfflineSoloRace =
      !!liveRaceState.alarm.is_local_solo || liveRaceState.alarm.room_id === SOLO_ROOM_ID;
    const fc = liveRaceState.friendChallenge;
    return (
      <LiveRaceScreen
        api={api}
        user={raceRunnerProfile}
        alarm={liveRaceState.alarm}
        race={liveRaceState.race}
        offlineSolo={isOfflineSoloRace}
        onLocalComplete={async (elapsedMs) => {
          const elapsedSecs = Math.max(1, Math.round(elapsedMs / 1000));
          if (fc) {
            const updatedFc = await api.completeFriendChallenge(fc.id, elapsedMs).catch(() => null);
            const nextRecap = await recordMissionCompletion({
              missions: liveRaceState.alarm.missions,
              source: fc.kind === 'live_duel' ? 'duel' : 'friend',
              elapsedSecs,
              won: updatedFc ? updatedFc.winner_id === raceRunnerProfile.id : true,
              currentStreak: raceRunnerProfile.streak,
            });
            setRecap(nextRecap);
            await syncStatsToServer(nextRecap);
            await refreshFriendsHub();
            const freshPuns = await api.getActivePunishments().catch(() => []);
            setPunishments(freshPuns);
            await engageNativePunishments(freshPuns);
            return;
          }
          const res = await applySoloRaceOutcome(
            liveRaceState.alarm,
            soloUser ?? raceRunnerProfile,
            'completed'
          );
          setSoloUser(res.user);
          const source = liveRaceState.alarm.id.startsWith('drop-')
            ? 'daily_drop'
            : liveRaceState.alarm.id.startsWith('quick-')
              ? 'quick'
              : 'alarm';
          const nextRecap = await recordMissionCompletion({
            missions: liveRaceState.alarm.missions,
            source,
            elapsedSecs,
            currentStreak: res.user.streak,
          });
          setRecap(nextRecap);
          const todayKey = formatLocalDateKey();
          const dayRec = nextRecap.days[todayKey] ?? createEmptyRecord();
          await syncStatsToServer(
            nextRecap,
            `Completed ${liveRaceState.alarm.title} in ${elapsedSecs}s`,
            source,
            computeDayReps(dayRec)
          );
          if (source === 'alarm') scheduleWakeUpCheck(liveRaceState.alarm);
        }}
        onLocalForfeit={async () => {
          if (fc) {
            await api.failFriendChallenge(fc.id).catch(() => {});
            const nextRecap = await recordChallengeFailure(
              fc.kind === 'live_duel' ? 'duel' : 'friend'
            );
            setRecap(nextRecap);
            await syncStatsToServer(nextRecap);
            const freshPuns = await api.getActivePunishments().catch(() => []);
            setPunishments(freshPuns);
            await engageNativePunishments(freshPuns);
            await refreshFriendsHub();
            return;
          }
          const res = await applySoloRaceOutcome(
            liveRaceState.alarm,
            soloUser ?? raceRunnerProfile,
            'forfeit'
          );
          setSoloUser(res.user);
          const nextRecap = await recordChallengeFailure('alarm');
          setRecap(nextRecap);
          const refreshed = await loadSoloPunishments();
          setSoloPunishments(refreshed);
          await engageNativePunishments(res.newPunishments);
        }}
        onOnlineComplete={async (elapsedMs) => {
          const nextRecap = await recordMissionCompletion({
            missions: liveRaceState.alarm.missions,
            source: 'alarm',
            elapsedSecs: Math.max(1, Math.round(elapsedMs / 1000)),
            currentStreak: raceRunnerProfile.streak,
          });
          setRecap(nextRecap);
          await syncStatsToServer(
            nextRecap,
            `Won live alarm race "${liveRaceState.alarm.title}" in ${Math.max(1, Math.round(elapsedMs / 1000))}s`,
            'alarm',
            computeDayReps(nextRecap.days[formatLocalDateKey()] ?? createEmptyRecord())
          );
          scheduleWakeUpCheck(liveRaceState.alarm);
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

  // Mandatory 100% solid opaque update gate — blocks app usage until user updates to latest APK
  if (updateInfo) {
    return (
      <View style={styles.updateFullScreen}>
        <View style={styles.updateCard}>
          <View style={styles.updateIconWrap}>
            <Download size={28} color={COLORS.mint} />
          </View>
          <View style={styles.updateRequiredBadge}>
            <Text style={styles.updateRequiredText}>{t.update.requiredBadge}</Text>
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
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={UI.mintBtnText}>{t.update.installBtn}</Text>
              )}
            </SpringButton>
            <SpringButton
              style={[styles.updateSecondaryBtn, { width: '100%' }]}
              onPress={() => Linking.openURL(updateInfo.apkUrl || updateInfo.releaseUrl).catch(() => {})}
            >
              <ExternalLink size={15} color={COLORS.text} />
              <Text style={styles.updateSecondaryText}>{t.update.openBrowserBtn}</Text>
            </SpringButton>
            <SpringButton
              style={[styles.updateRecheckBtn, { width: '100%' }]}
              disabled={checkingUpdate}
              onPress={async () => {
                setCheckingUpdate(true);
                const info = await checkForAppUpdate().catch(() => null);
                setCheckingUpdate(false);
                setUpdateInfo(info?.available ? info : null);
              }}
            >
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={COLORS.textMuted} />
              ) : (
                <>
                  <RefreshCw size={14} color={COLORS.textMuted} />
                  <Text style={styles.updateLaterText}>{t.update.recheckBtn}</Text>
                </>
              )}
            </SpringButton>
          </View>
        </View>
      </View>
    );
  }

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
          } else {
            setSelectedRoomId(null);
            setTab('home');
          }
        }}
        onEnterSoloMode={handleEnterSoloMode}
      />
    );
  }

  const todayRec = recap.days[formatLocalDateKey()] ?? createEmptyRecord();
  const todayGrade = computeDayGrade(todayRec);
  const todayReps = computeDayReps(todayRec);
  const unlockedBadgesCount = computeUnlockedBadges(
    recap,
    (activeProfile ?? soloUser)?.streak ?? 0
  ).filter((b) => b.unlocked).length;
  const questsDoneCount = computeDailyQuests(todayRec).filter((q) => q.done).length;
  const xpRank = computeXpAndRank(recap);
  const rankName =
    xpRank.rankId === 'diamond'
      ? t.recap.rankDiamond
      : xpRank.rankId === 'platinum'
        ? t.recap.rankPlatinum
        : xpRank.rankId === 'gold'
          ? t.recap.rankGold
          : xpRank.rankId === 'silver'
            ? t.recap.rankSilver
            : t.recap.rankBronze;
  const rankLabel = `${rankName} Lv.${xpRank.level}`;
  const nextAlarm = findNextAlarmOccurrence(
    appMode === 'solo' ? soloAlarms : combinedAlarms
  );

  const pendingFriendActionCount =
    (friendsHub?.incoming_requests.length ?? 0) + urgentFriendChallenges.length;

  const navItems =
    appMode === 'solo'
      ? [
          {
            key: 'home' as const,
            label: 'Solo',
            renderIcon: (active: boolean) => (
              <AlarmClock size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'recap' as const,
            label: t.nav.recap,
            renderIcon: (active: boolean) => (
              <Award size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'penalties' as const,
            label: t.nav.punishments,
            badge: mergedPunishments.length > 0,
            renderIcon: (active: boolean) => (
              <ShieldAlert size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'settings' as const,
            label: t.nav.settings,
            renderIcon: (active: boolean) => (
              <Settings size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
        ]
      : [
          {
            key: 'home' as const,
            label: t.nav.home,
            renderIcon: (active: boolean) => (
              <Home size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'friends' as const,
            label: t.nav.friends,
            badge: pendingFriendActionCount > 0,
            renderIcon: (active: boolean) => (
              <Swords size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'rooms' as const,
            label: t.nav.rooms,
            renderIcon: (active: boolean) => (
              <Users size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'penalties' as const,
            label: t.nav.punishments,
            badge: mergedPunishments.length > 0,
            renderIcon: (active: boolean) => (
              <ShieldAlert size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
          {
            key: 'settings' as const,
            label: t.nav.settings,
            renderIcon: (active: boolean) => (
              <Settings size={19} color={active ? COLORS.primary : COLORS.textMuted} />
            ),
          },
        ];

  return (
    <View style={{ flex: 1 }}>
      {incomingToast && (
        <View style={styles.toastWrap}>
          <View style={styles.toastCard}>
            <View style={styles.toastIcon}>
              <Flame size={16} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.toastTitle} numberOfLines={1}>
                {incomingToast.title}
              </Text>
              <Text style={styles.toastBody} numberOfLines={2}>
                {incomingToast.body}
              </Text>
            </View>
            <SpringButton
              style={styles.toastOpenBtn}
              onPress={() => {
                const cur = incomingToast;
                setIncomingToast(null);
                if (cur.challenge && cur.challenge.status === 'active') {
                  handleStartFriendChallenge(cur.challenge);
                } else if (cur.openTab === 'dares') {
                  setFriendsInitialSubTab('challenges');
                  setTab('friends');
                } else if (cur.openTab === 'penalties') {
                  setTab('penalties');
                } else {
                  setFriendsInitialSubTab('friends');
                  setTab('friends');
                }
              }}
            >
              <Text style={styles.toastOpenTxt}>{t.friends.incomingToastOpen}</Text>
            </SpringButton>
            <SpringButton style={{ padding: 4 }} onPress={() => setIncomingToast(null)}>
              <X size={15} color={COLORS.textMuted} />
            </SpringButton>
          </View>
        </View>
      )}
      <FadeSlideView key={`${appMode}-${tab}-${selectedRoomId ?? 'root'}-${showOnlineSoloView ? 'solo' : showOnlineRecap ? 'recap' : 'main'}`} style={{ flex: 1 }}>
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
                initialTab={soloInitialTab}
                onOpenBuilder={() => setShowSoloBuilder(true)}
                onToggleAlarm={handleToggleSoloAlarm}
                onDeleteAlarm={handleDeleteSoloAlarm}
                onTriggerAlarmNow={handleTriggerSoloNow}
                onStartQuickChallenge={handleStartQuickChallenge}
                onUpdateDailyDrops={handleUpdateDailyDrops}
                onRerollDailyDrops={handleRerollDailyDrops}
                onTestDropNow={handleTestDropNow}
                onOpenPunishments={() => setTab('penalties')}
                todayGrade={todayGrade}
                todayReps={todayReps}
                questsDoneCount={questsDoneCount}
                rankLabel={rankLabel}
                nextAlarm={nextAlarm}
                onOpenRecap={() =>
                  appMode === 'solo' ? setTab('recap') : setShowOnlineRecap(true)
                }
                onSwitchOnline={() => {
                  setAllAlarms([]);
                  const keepIds = [
                    ...soloAlarms.filter((a) => a.enabled).map((a) => a.id),
                    ...(dailyConfig.enabled
                      ? scheduledDrops
                          .filter((d) => !d.triggered && d.trigger_at_ms > Date.now())
                          .map((d) => d.id)
                      : []),
                  ];
                  pruneScheduledAlarms(keepIds).catch(() => {});
                  saveAppMode(null).catch(() => {});
                  setAppMode('auth');
                }}
              />
            </View>
          ) : appMode === 'online' && showOnlineRecap ? (
            <DailyRecapScreen
              recap={recap}
              streak={user?.streak ?? 0}
              displayName={user?.display_name ?? 'Racer'}
              onBack={() => setShowOnlineRecap(false)}
            />
          ) : (
            <HomeScreen
              user={user!}
              rooms={rooms}
              activePunishments={mergedPunishments}
              soloAlarmCount={soloAlarms.length}
              todayGrade={todayGrade}
              todayReps={todayReps}
              unlockedBadgesCount={unlockedBadgesCount}
              questsDoneCount={questsDoneCount}
              rankLabel={rankLabel}
              nextAlarm={nextAlarm}
              pendingFriendsCount={pendingFriendActionCount}
              urgentChallenges={urgentFriendChallenges}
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
              onOpenSoloAlarms={() => {
                setSoloInitialTab('alarms');
                setShowOnlineSoloView(true);
              }}
              onOpenQuickChallenge={() => {
                setSoloInitialTab('quick');
                setShowOnlineSoloView(true);
              }}
              onOpenRecap={() => setShowOnlineRecap(true)}
              onOpenFriends={(openDares = false) => {
                setFriendsInitialSubTab(openDares ? 'challenges' : 'friends');
                setTab('friends');
                refreshFriendsHub(false).catch(() => {});
              }}
              onStartFriendChallenge={handleStartFriendChallenge}
            />
          ))}

        {tab === 'recap' && (
          <DailyRecapScreen
            recap={recap}
            streak={(activeProfile ?? soloUser)?.streak ?? 0}
            displayName={(activeProfile ?? soloUser)?.display_name ?? 'Solo Racer'}
          />
        )}

        {appMode === 'online' && tab === 'friends' && (
          <FriendsScreen
            api={api}
            user={user!}
            hub={friendsHub}
            loading={friendsLoading}
            initialSubTab={friendsInitialSubTab}
            externalNotice={friendsNotice}
            onRefresh={() => {
              refreshFriendsHub(false).catch(() => {});
            }}
            onOpenSettings={() => setTab('settings')}
            onStartChallenge={handleStartFriendChallenge}
          />
        )}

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
            onRedeemMissionCompleted={async (mission) => {
              const nextRecap = await recordMissionCompletion({
                missions: [{ id: newUuid(), config: mission }],
                source: 'redemption',
                currentStreak: (activeProfile ?? soloUser)?.streak ?? 0,
              });
              setRecap(nextRecap);
              await syncStatsToServer(nextRecap);
            }}
            onRefresh={refreshData}
          />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            serverUrl={serverUrl}
            username={activeProfile?.username ?? 'solo_racer'}
            isOfflineMode={appMode === 'solo'}
            activeStartHour={friendsHub?.active_start_hour ?? user?.active_start_hour ?? 0}
            activeEndHour={friendsHub?.active_end_hour ?? user?.active_end_hour ?? 24}
            onSaveActiveHours={async (startHr, endHr) => {
              const tzOffset = -new Date().getTimezoneOffset();
              await api.updateActiveHours(startHr, endHr, tzOffset);
              await refreshData();
            }}
            onSaveServerUrl={(u) => {
              setServerUrl(u);
              AsyncStorage.setItem('wakerace_server_url', u).catch(() => {});
            }}
            onEmergencyStopAlarms={handleEmergencyStopAlarms}
            onSignOut={() => {
              clearBackgroundSession().catch(() => {});
              hubHydratedOnceRef.current = false;
              notifiedDareKeysRef.current.clear();
              setToken(null);
              setUser(null);
              setFriendsHub(null);
              setAllAlarms([]);
              const keepIds = [
                ...soloAlarms.filter((a) => a.enabled).map((a) => a.id),
                ...(dailyConfig.enabled
                  ? scheduledDrops
                      .filter((d) => !d.triggered && d.trigger_at_ms > Date.now())
                      .map((d) => d.id)
                  : []),
              ];
              pruneScheduledAlarms(keepIds).catch(() => {});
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
          key={`dock-${appMode}-${navItems.length}`}
          variant="dock"
          activeKey={tab}
          onSelect={(key) => {
            setTab(key);
            if (key !== 'rooms') setSelectedRoomId(null);
            if (key !== 'home') {
              setShowOnlineSoloView(false);
              setShowOnlineRecap(false);
            }
            if (key === 'friends') {
              setFriendsInitialSubTab(urgentFriendChallenges.length > 0 ? 'challenges' : 'friends');
              refreshFriendsHub(false).catch(() => {});
            }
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

      {wakeCheckModal && (
        <Modal visible transparent animationType="fade">
          <View style={[styles.updateFullScreen, { backgroundColor: 'rgba(23, 25, 30, 0.45)' }]}>
            <View style={[styles.updateCard, { borderColor: COLORS.amber }]}>
              <Text style={[styles.updateRequiredText, { color: COLORS.amber }]}>
                WAKE-UP CHECK · {wakeCheckModal.secondsLeft}s
              </Text>
              <Text style={styles.updateTitle}>{t.wakeCheck.title}</Text>
              <Text style={styles.updateDesc}>{t.wakeCheck.subtitle}</Text>
              <SpringButton
                style={[UI.mintBtn, { width: '100%', marginTop: 6 }]}
                onPress={() => setWakeCheckModal(null)}
              >
                <Text style={UI.mintBtnText}>{t.wakeCheck.confirmBtn}</Text>
              </SpringButton>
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
      <StatusBar barStyle="dark-content" />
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
    backgroundColor: '#EAE5DC',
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
  updateFullScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  updateCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: COLORS.borderElevated,
    padding: 26,
    alignItems: 'center',
    gap: 12,
    shadowColor: '#2B2116',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 12,
  },
  updateIconWrap: {
    width: 62,
    height: 62,
    borderRadius: 19,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  updateRequiredBadge: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(217, 45, 75, 0.30)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  updateRequiredText: {
    color: COLORS.crimson,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  updateVersionPill: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  updateVersionText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  updateTitle: { color: COLORS.text, fontSize: 21, fontWeight: '900', textAlign: 'center' },
  updateDesc: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  updateActions: { width: '100%', gap: 10, marginTop: 8 },
  updateSecondaryBtn: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateSecondaryText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  updateRecheckBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateLaterText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700' },
  toastWrap: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    zIndex: 50,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.crimson,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 12,
    shadowColor: COLORS.crimson,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 10,
  },
  toastIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: COLORS.crimson,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTitle: { color: COLORS.text, fontSize: 13, fontWeight: '900' },
  toastBody: { color: COLORS.textMuted, fontSize: 11, marginTop: 1, lineHeight: 15 },
  toastOpenBtn: {
    backgroundColor: COLORS.crimson,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  toastOpenTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
});
