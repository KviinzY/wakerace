import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivePunishment,
  DailyDropsConfig,
  MissionStep,
  newUuid,
  PunishmentConfig,
  RaceSummary,
  ScheduledDailyDrop,
  SharedAlarm,
  UserProfile,
} from './types';

export const SOLO_ROOM_ID = 'local-solo-room';

const KEY_SOLO_PROFILE = 'wakerace_solo_profile';
const KEY_SOLO_ALARMS = 'wakerace_solo_alarms';
const KEY_SOLO_PUNISHMENTS = 'wakerace_solo_punishments';
const KEY_APP_MODE = 'wakerace_app_mode';
const KEY_DEFAULT_RINGTONE = 'wakerace_default_ringtone';
const KEY_DAILY_DROPS_CFG = 'wakerace_daily_drops_cfg';
const KEY_DAILY_DROPS_SCHED = 'wakerace_daily_drops_sched';

export type StoredAppMode = 'solo' | 'online';

export interface StoredRingtonePref {
  uri: string;
  title: string;
}

export function createDefaultSoloProfile(displayName?: string): UserProfile {
  return {
    id: 'solo-local-user',
    username: 'solo_racer',
    display_name: displayName?.trim() || 'Solo Racer',
    elo: 1000,
    streak: 0,
    wins: 0,
    losses: 0,
    vacation_passes: 0,
    completed_challenges: 0,
    is_guest: true,
  };
}

export async function loadAppMode(): Promise<StoredAppMode | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_APP_MODE);
    return raw === 'solo' || raw === 'online' ? raw : null;
  } catch {
    return null;
  }
}

export async function saveAppMode(mode: StoredAppMode | null): Promise<void> {
  try {
    if (mode === null) {
      await AsyncStorage.removeItem(KEY_APP_MODE);
    } else {
      await AsyncStorage.setItem(KEY_APP_MODE, mode);
    }
  } catch {}
}

export async function loadSoloProfile(defaultName?: string): Promise<UserProfile> {
  try {
    const raw = await AsyncStorage.getItem(KEY_SOLO_PROFILE);
    if (raw) {
      return JSON.parse(raw) as UserProfile;
    }
  } catch {}
  const profile = createDefaultSoloProfile(defaultName);
  await saveSoloProfile(profile);
  return profile;
}

export async function saveSoloProfile(profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(KEY_SOLO_PROFILE, JSON.stringify(profile));
}

export async function loadSoloAlarms(): Promise<SharedAlarm[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_SOLO_ALARMS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SharedAlarm[]) : [];
    }
  } catch {}
  return [];
}

export async function saveSoloAlarms(alarms: SharedAlarm[]): Promise<void> {
  await AsyncStorage.setItem(KEY_SOLO_ALARMS, JSON.stringify(alarms));
}

export async function loadSoloPunishments(): Promise<ActivePunishment[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_SOLO_PUNISHMENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const active = (parsed as ActivePunishment[]).filter((p) => {
      if (p.status !== 'active') return false;
      if (p.expires_at && new Date(p.expires_at).getTime() <= now) return false;
      return true;
    });
    if (active.length !== parsed.length) {
      await saveSoloPunishments(active);
    }
    return active;
  } catch {
    return [];
  }
}

export async function saveSoloPunishments(punishments: ActivePunishment[]): Promise<void> {
  await AsyncStorage.setItem(KEY_SOLO_PUNISHMENTS, JSON.stringify(punishments));
}

export function buildLocalSoloRace(alarm: SharedAlarm, user: UserProfile): RaceSummary {
  const now = Date.now();
  const timeoutMins = Math.max(1, alarm.race_timeout_minutes || 15);
  return {
    id: newUuid(),
    room_id: SOLO_ROOM_ID,
    alarm_id: alarm.id,
    started_at: new Date(now).toISOString(),
    deadline_at: new Date(now + timeoutMins * 60_000).toISOString(),
    finished_at: null,
    loser_rule: { type: 'dnf_only' },
    is_simulation: false,
    participants: [
      {
        user_id: user.id,
        username: user.display_name || user.username,
        is_bot: false,
        status: 'racing',
        current_step: 0,
        total_steps: alarm.missions.length,
        step_progress_pct: 0,
        dismissed_at: new Date(now).toISOString(),
        finished_at: null,
        finish_elapsed_ms: null,
        rank: null,
        is_loser: false,
      },
    ],
  };
}

function computeExpiresAt(config: PunishmentConfig, nowMs: number): string | null {
  if (config.type === 'phone_lockdown') {
    return new Date(nowMs + Math.max(1, config.duration_minutes) * 60_000).toISOString();
  }
  if (config.type === 'app_block') {
    if (config.duration_mode.mode === 'minutes') {
      return new Date(nowMs + Math.max(1, config.duration_mode.minutes) * 60_000).toISOString();
    }
    if (config.duration_mode.mode === 'hours') {
      return new Date(nowMs + Math.max(1, config.duration_mode.hours) * 3_600_000).toISOString();
    }
    if (config.duration_mode.mode === 'until_end_of_day') {
      const endOfDay = new Date(nowMs);
      endOfDay.setHours(23, 59, 59, 999);
      return endOfDay.toISOString();
    }
    return null;
  }
  if (config.type === 'shame_badge') {
    return new Date(nowMs + Math.max(1, config.duration_hours) * 3_600_000).toISOString();
  }
  return null;
}

export async function applySoloRaceOutcome(
  alarm: SharedAlarm,
  user: UserProfile,
  outcome: 'completed' | 'forfeit'
): Promise<{ user: UserProfile; newPunishments: ActivePunishment[] }> {
  const nowMs = Date.now();
  const existing = await loadSoloPunishments();

  if (outcome === 'completed') {
    const nextCompleted = (user.completed_challenges ?? 0) + 1;
    const earnedJoker = nextCompleted % 10 === 0 ? 1 : 0;
    const updatedUser: UserProfile = {
      ...user,
      wins: user.wins + 1,
      streak: user.streak + 1,
      elo: user.elo + 15,
      completed_challenges: nextCompleted,
      vacation_passes: user.vacation_passes + earnedJoker,
    };
    await saveSoloProfile(updatedUser);
    return { user: updatedUser, newPunishments: [] };
  }

  const updatedUser: UserProfile = {
    ...user,
    losses: user.losses + 1,
    streak: 0,
    elo: Math.max(0, user.elo - 10),
  };
  await saveSoloProfile(updatedUser);

  const createdAt = new Date(nowMs).toISOString();
  const raceId = newUuid();
  const newPunishments: ActivePunishment[] = alarm.punishments.map((config) => ({
    id: newUuid(),
    room_id: SOLO_ROOM_ID,
    race_id: raceId,
    user_id: user.id,
    username: user.display_name || user.username,
    config,
    status: 'active',
    created_at: createdAt,
    expires_at: computeExpiresAt(config, nowMs),
    resolved_at: null,
  }));

  await saveSoloPunishments([...existing, ...newPunishments]);
  return { user: updatedUser, newPunishments };
}

export async function redeemSoloPunishment(punishmentId: string): Promise<ActivePunishment[]> {
  const existing = await loadSoloPunishments();
  const remaining = existing.filter((p) => p.id !== punishmentId);
  await saveSoloPunishments(remaining);
  return remaining;
}

export async function loadDefaultRingtone(): Promise<StoredRingtonePref | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_DEFAULT_RINGTONE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.uri && parsed?.title) return parsed as StoredRingtonePref;
  } catch {}
  return null;
}

export async function saveDefaultRingtone(pref: StoredRingtonePref): Promise<void> {
  await AsyncStorage.setItem(KEY_DEFAULT_RINGTONE, JSON.stringify(pref));
}

export function createDefaultDailyDropsConfig(): DailyDropsConfig {
  return {
    enabled: false,
    drops_per_day: 1,
    window_start_hour: 10,
    window_end_hour: 21,
    active_days: [0, 1, 2, 3, 4, 5, 6],
    mode: 'random_one',
    deadline_minutes: 15,
    missions: [
      { id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } },
      { id: newUuid(), config: { type: 'pose_exercise', exercise: 'plank_seconds', target: 30 } },
      { id: newUuid(), config: { type: 'pose_exercise', exercise: 'squats', target: 15 } },
    ],
    punishments: [],
    sound: 'apple_radar',
    system_ringtone_uri: 'default',
    system_ringtone_title: 'Phone Default Alarm',
  };
}

export async function loadDailyDropsConfig(): Promise<DailyDropsConfig> {
  try {
    const raw = await AsyncStorage.getItem(KEY_DAILY_DROPS_CFG);
    if (raw) {
      return { ...createDefaultDailyDropsConfig(), ...JSON.parse(raw) };
    }
  } catch {}
  return createDefaultDailyDropsConfig();
}

export async function saveDailyDropsConfig(cfg: DailyDropsConfig): Promise<void> {
  await AsyncStorage.setItem(KEY_DAILY_DROPS_CFG, JSON.stringify(cfg));
}

export async function loadScheduledDailyDrops(): Promise<ScheduledDailyDrop[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_DAILY_DROPS_SCHED);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ScheduledDailyDrop[]) : [];
    }
  } catch {}
  return [];
}

export async function saveScheduledDailyDrops(drops: ScheduledDailyDrop[]): Promise<void> {
  await AsyncStorage.setItem(KEY_DAILY_DROPS_SCHED, JSON.stringify(drops));
}

export function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function generateDropsForDate(
  cfg: DailyDropsConfig,
  date: Date,
  minGapMinutes = 60,
  randFn: () => number = Math.random
): ScheduledDailyDrop[] {
  if (!cfg.active_days.includes(date.getDay())) return [];
  const pool =
    cfg.missions.length > 0
      ? cfg.missions
      : [{ id: newUuid(), config: { type: 'pose_exercise' as const, exercise: 'pushups' as const, target: 10 } }];

  const count = Math.max(1, Math.min(6, Math.round(cfg.drops_per_day || 1)));
  const startHour = Math.max(0, Math.min(22, Math.floor(cfg.window_start_hour)));
  const endHour = Math.max(startHour + 1, Math.min(23, Math.floor(cfg.window_end_hour)));
  const startMin = startHour * 60;
  const endMin = endHour * 60;
  const totalSpan = Math.max(15, endMin - startMin);

  const effectiveGap =
    count <= 1 ? 0 : Math.min(minGapMinutes, Math.max(5, Math.floor(totalSpan / (count * 1.4))));
  const bucketSize = totalSpan / count;

  const pickedMinutes: number[] = [];
  for (let i = 0; i < count; i++) {
    const rawBucketStart = startMin + i * bucketSize;
    const prevGuard = i === 0 ? startMin : pickedMinutes[i - 1] + effectiveGap;
    const minCandidate = Math.max(rawBucketStart, prevGuard);
    const remainingSlots = count - 1 - i;
    const maxCandidate = Math.min(
      startMin + (i + 1) * bucketSize - 1,
      endMin - remainingSlots * effectiveGap - 1
    );
    const chosen =
      maxCandidate <= minCandidate
        ? Math.min(endMin - 1, Math.round(minCandidate))
        : Math.round(minCandidate + randFn() * (maxCandidate - minCandidate));
    pickedMinutes.push(Math.max(startMin, Math.min(endMin - 1, chosen)));
  }

  const dateKey = formatLocalDateKey(date);
  return pickedMinutes.map((mins, idx) => {
    const hh = Math.floor(mins / 60);
    const mm = mins % 60;
    const triggerDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm, 0, 0);
    const selectedMissions: MissionStep[] =
      cfg.mode === 'all_missions'
        ? pool
        : [pool[Math.min(pool.length - 1, Math.floor(randFn() * pool.length))]];

    return {
      id: `drop-${dateKey}-${idx}`,
      date_key: dateKey,
      trigger_at_ms: triggerDate.getTime(),
      hour: hh,
      minute: mm,
      missions: selectedMissions,
      triggered: false,
    };
  });
}

export async function ensureScheduledDailyDrops(
  cfg: DailyDropsConfig,
  now: Date = new Date(),
  forceReroll = false,
  randFn: () => number = Math.random
): Promise<{ drops: ScheduledDailyDrop[]; cancelledIds: string[] }> {
  const prev = await loadScheduledDailyDrops();
  const prevIds = prev.map((d) => d.id);

  if (!cfg.enabled) {
    await saveScheduledDailyDrops([]);
    return { drops: [], cancelledIds: prevIds };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const todayKey = formatLocalDateKey(today);
  const tomorrowKey = formatLocalDateKey(tomorrow);
  const nowMs = now.getTime();

  const keptToday = !forceReroll ? prev.filter((d) => d.date_key === todayKey) : [];
  const todayDrops =
    keptToday.length > 0
      ? keptToday
      : generateDropsForDate(cfg, today, 60, randFn).filter((d) => d.trigger_at_ms > nowMs);

  const keptTomorrow = !forceReroll ? prev.filter((d) => d.date_key === tomorrowKey) : [];
  const tomorrowDrops =
    keptTomorrow.length > 0 ? keptTomorrow : generateDropsForDate(cfg, tomorrow, 60, randFn);

  const next = [...todayDrops, ...tomorrowDrops].sort((a, b) => a.trigger_at_ms - b.trigger_at_ms);
  await saveScheduledDailyDrops(next);

  const activeIds = new Set(next.filter((d) => !d.triggered && d.trigger_at_ms > nowMs).map((d) => d.id));
  const cancelledIds = prevIds.filter((id) => !activeIds.has(id));
  return { drops: next, cancelledIds };
}

export async function markDailyDropTriggered(dropId: string): Promise<ScheduledDailyDrop[]> {
  const prev = await loadScheduledDailyDrops();
  const next = prev.map((d) => (d.id === dropId ? { ...d, triggered: true } : d));
  await saveScheduledDailyDrops(next);
  return next;
}

export function buildAlarmFromDailyDrop(drop: ScheduledDailyDrop, cfg: DailyDropsConfig): SharedAlarm {
  return {
    id: drop.id,
    room_id: SOLO_ROOM_ID,
    title: 'Random Daily Challenge',
    hour: drop.hour,
    minute: drop.minute,
    repeat_days: cfg.active_days,
    timezone_mode: 'local_time',
    enabled: true,
    sound: cfg.sound,
    system_ringtone_uri: cfg.system_ringtone_uri ?? 'default',
    system_ringtone_title: cfg.system_ringtone_title ?? 'Phone Default Alarm',
    is_local_solo: true,
    fade_in_secs: 10,
    lock_window_minutes: 0,
    race_timeout_minutes: Math.max(1, cfg.deadline_minutes || 15),
    wake_up_check_minutes: null,
    missions: drop.missions,
    loser_rule: { type: 'dnf_only' },
    punishments: cfg.punishments,
    created_at: new Date().toISOString(),
  };
}

export function buildQuickChallengeAlarm(
  missions: MissionStep[],
  punishments: PunishmentConfig[],
  deadlineMinutes = 15
): SharedAlarm {
  const now = new Date();
  return {
    id: `quick-${newUuid()}`,
    room_id: SOLO_ROOM_ID,
    title: 'Quick Challenge',
    hour: now.getHours(),
    minute: now.getMinutes(),
    repeat_days: [],
    timezone_mode: 'local_time',
    enabled: false,
    sound: 'apple_radar',
    system_ringtone_uri: 'default',
    system_ringtone_title: 'Phone Default Alarm',
    is_local_solo: true,
    fade_in_secs: 0,
    lock_window_minutes: 0,
    race_timeout_minutes: Math.max(1, deadlineMinutes),
    wake_up_check_minutes: null,
    missions:
      missions.length > 0
        ? missions
        : [{ id: newUuid(), config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } }],
    loser_rule: { type: 'dnf_only' },
    punishments,
    created_at: now.toISOString(),
  };
}
