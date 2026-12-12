import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivePunishment,
  newUuid,
  PunishmentConfig,
  RaceSummary,
  SharedAlarm,
  UserProfile,
} from './types';

export const SOLO_ROOM_ID = 'local-solo-room';

const KEY_SOLO_PROFILE = 'wakerace_solo_profile';
const KEY_SOLO_ALARMS = 'wakerace_solo_alarms';
const KEY_SOLO_PUNISHMENTS = 'wakerace_solo_punishments';
const KEY_APP_MODE = 'wakerace_app_mode';

export type StoredAppMode = 'solo' | 'online';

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
