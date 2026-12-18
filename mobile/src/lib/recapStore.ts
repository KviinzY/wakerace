import AsyncStorage from '@react-native-async-storage/async-storage';
import { MissionStep } from './types';

const KEY_RECAP_STATE = 'wakerace_global_recap_v1';

export type DayGrade = 'S' | 'A' | 'B' | 'C' | 'F';
export type MissionSource = 'alarm' | 'quick' | 'daily_drop' | 'friend' | 'duel' | 'redemption';

export interface DailyRecapRecord {
  pushups: number;
  chair_dips: number;
  squats: number;
  situps: number;
  jumping_jacks: number;
  plank_seconds: number;
  high_knees: number;
  lunges: number;
  burpees: number;
  wall_sit_seconds: number;
  alarms_completed: number;
  quick_completed: number;
  daily_drops_completed: number;
  friend_completed: number;
  friend_failed: number;
  duels_won: number;
  duels_lost: number;
  lockdowns_redeemed: number;
}

export interface PersonalRecords {
  best_day_pushups: number;
  best_day_total_reps: number;
  fastest_challenge_secs: number | null;
  earliest_wake_hour: number | null;
  best_streak: number;
}

export interface RecapState {
  days: Record<string, DailyRecapRecord>;
  totals: DailyRecapRecord;
  prs: PersonalRecords;
}

export interface BadgeProgress {
  id:
    | 'first_blood'
    | 'pushup_club_1000'
    | 'early_bird'
    | 'iron_streak'
    | 'speed_demon'
    | 'comeback_king'
    | 'duel_champion'
    | 'unbroken';
  unlocked: boolean;
  current: number;
  target: number;
}

export function createEmptyRecord(): DailyRecapRecord {
  return {
    pushups: 0,
    chair_dips: 0,
    squats: 0,
    situps: 0,
    jumping_jacks: 0,
    plank_seconds: 0,
    high_knees: 0,
    lunges: 0,
    burpees: 0,
    wall_sit_seconds: 0,
    alarms_completed: 0,
    quick_completed: 0,
    daily_drops_completed: 0,
    friend_completed: 0,
    friend_failed: 0,
    duels_won: 0,
    duels_lost: 0,
    lockdowns_redeemed: 0,
  };
}

export function createEmptyRecapState(): RecapState {
  return {
    days: {},
    totals: createEmptyRecord(),
    prs: {
      best_day_pushups: 0,
      best_day_total_reps: 0,
      fastest_challenge_secs: null,
      earliest_wake_hour: null,
      best_streak: 0,
    },
  };
}

export function formatLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDayReps(day: DailyRecapRecord): number {
  return (
    day.pushups +
    day.chair_dips +
    day.squats +
    day.situps +
    day.jumping_jacks +
    (day.high_knees ?? 0) +
    (day.lunges ?? 0) +
    (day.burpees ?? 0) +
    Math.floor(day.plank_seconds / 5) +
    Math.floor((day.wall_sit_seconds ?? 0) / 5)
  );
}

export function computeDayMissionsCompleted(day: DailyRecapRecord): number {
  return (
    day.alarms_completed +
    day.quick_completed +
    day.daily_drops_completed +
    day.friend_completed +
    day.duels_won +
    day.lockdowns_redeemed
  );
}

export function computeDayGrade(day: DailyRecapRecord): DayGrade {
  const reps = computeDayReps(day);
  const completed = computeDayMissionsCompleted(day);
  const failed = day.friend_failed + day.duels_lost;

  if (completed === 0 && reps === 0) {
    return failed > 0 ? 'F' : 'C';
  }
  const score = completed * 25 + reps - failed * 20;
  if (score >= 95 && failed === 0) return 'S';
  if (score >= 60) return 'A';
  if (score >= 30) return 'B';
  if (score >= 10) return 'C';
  return 'F';
}

export function computeUnlockedBadges(state: RecapState, currentStreak = 0): BadgeProgress[] {
  const maxStreak = Math.max(currentStreak, state.prs.best_streak);
  const totalCompleted = computeDayMissionsCompleted(state.totals);
  const fastest = state.prs.fastest_challenge_secs;

  return [
    {
      id: 'first_blood',
      unlocked: totalCompleted >= 1,
      current: Math.min(totalCompleted, 1),
      target: 1,
    },
    {
      id: 'pushup_club_1000',
      unlocked: state.totals.pushups >= 1000,
      current: Math.min(state.totals.pushups, 1000),
      target: 1000,
    },
    {
      id: 'early_bird',
      unlocked: state.prs.earliest_wake_hour !== null && state.prs.earliest_wake_hour <= 7,
      current: state.prs.earliest_wake_hour !== null && state.prs.earliest_wake_hour <= 7 ? 1 : 0,
      target: 1,
    },
    {
      id: 'iron_streak',
      unlocked: maxStreak >= 7,
      current: Math.min(maxStreak, 7),
      target: 7,
    },
    {
      id: 'speed_demon',
      unlocked: fastest !== null && fastest <= 20,
      current: fastest !== null && fastest <= 20 ? 1 : 0,
      target: 1,
    },
    {
      id: 'comeback_king',
      unlocked: state.totals.lockdowns_redeemed >= 1,
      current: Math.min(state.totals.lockdowns_redeemed, 1),
      target: 1,
    },
    {
      id: 'duel_champion',
      unlocked: state.totals.duels_won >= 5,
      current: Math.min(state.totals.duels_won, 5),
      target: 5,
    },
    {
      id: 'unbroken',
      unlocked: state.totals.friend_completed >= 10,
      current: Math.min(state.totals.friend_completed, 10),
      target: 10,
    },
  ];
}

export type RankTierId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface DailyQuestItem {
  id: 'early_riser' | 'rep_crusher' | 'challenge_grinder';
  xpReward: number;
  current: number;
  target: number;
  done: boolean;
}

export interface XpRankSummary {
  xp: number;
  level: number;
  levelProgressPct: number;
  xpToNext: number;
  rankId: RankTierId;
}

export function computeDailyQuests(today: DailyRecapRecord): DailyQuestItem[] {
  const alarmsOrDrops = today.alarms_completed + today.daily_drops_completed;
  const reps = computeDayReps(today);
  const challenges = today.quick_completed + today.friend_completed + today.duels_won;

  return [
    {
      id: 'early_riser',
      xpReward: 50,
      current: Math.min(alarmsOrDrops, 1),
      target: 1,
      done: alarmsOrDrops >= 1,
    },
    {
      id: 'rep_crusher',
      xpReward: 60,
      current: Math.min(reps, 30),
      target: 30,
      done: reps >= 30,
    },
    {
      id: 'challenge_grinder',
      xpReward: 40,
      current: Math.min(challenges, 1),
      target: 1,
      done: challenges >= 1,
    },
  ];
}

export function computeXpAndRank(state: RecapState): XpRankSummary {
  const totalReps = computeDayReps(state.totals);
  const totalMissions = computeDayMissionsCompleted(state.totals);
  const xp =
    totalReps * 2 +
    totalMissions * 35 +
    state.totals.duels_won * 25 +
    state.totals.alarms_completed * 20;

  const xpPerLevel = 250;
  const level = Math.floor(xp / xpPerLevel) + 1;
  const intoLevel = xp % xpPerLevel;
  const levelProgressPct = Math.round((intoLevel / xpPerLevel) * 100);
  const xpToNext = xpPerLevel - intoLevel;

  const rankId: RankTierId =
    level >= 20
      ? 'diamond'
      : level >= 12
        ? 'platinum'
        : level >= 6
          ? 'gold'
          : level >= 3
            ? 'silver'
            : 'bronze';

  return { xp, level, levelProgressPct, xpToNext, rankId };
}

export function getLast7Days(
  state: RecapState,
  now = new Date()
): Array<{ dateKey: string; label: string; record: DailyRecapRecord; reps: number; grade: DayGrade }> {
  const out: Array<{
    dateKey: string;
    label: string;
    record: DailyRecapRecord;
    reps: number;
    grade: DayGrade;
  }> = [];
  const weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = formatLocalDateKey(d);
    const rec = state.days[key] ?? createEmptyRecord();
    out.push({
      dateKey: key,
      label: weekdayShort[d.getDay()],
      record: rec,
      reps: computeDayReps(rec),
      grade: computeDayGrade(rec),
    });
  }
  return out;
}

export function computeWeeklySyncPayload(state: RecapState, now = new Date()) {
  const todayKey = formatLocalDateKey(now);
  const today = state.days[todayKey] ?? createEmptyRecord();
  const last7 = getLast7Days(state, now);
  const weekly_reps = last7.reduce((acc, item) => acc + item.reps, 0);
  const weekly_missions = last7.reduce((acc, item) => acc + computeDayMissionsCompleted(item.record), 0);
  const weekly_wins = last7.reduce((acc, item) => acc + item.record.duels_won, 0);

  return {
    date_key: todayKey,
    today_reps: computeDayReps(today),
    total_reps: computeDayReps(state.totals),
    weekly_reps,
    weekly_points: weekly_reps * 2 + weekly_missions * 25 + weekly_wins * 30,
    alarms_completed: state.totals.alarms_completed,
    duels_won: state.totals.duels_won,
  };
}

export async function loadRecapState(): Promise<RecapState> {
  try {
    const raw = await AsyncStorage.getItem(KEY_RECAP_STATE);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RecapState>;
      return {
        days: parsed.days ?? {},
        totals: { ...createEmptyRecord(), ...(parsed.totals ?? {}) },
        prs: { ...createEmptyRecapState().prs, ...(parsed.prs ?? {}) },
      };
    }
  } catch {}
  return createEmptyRecapState();
}

export async function saveRecapState(state: RecapState): Promise<void> {
  // Prune to latest 35 days to keep AsyncStorage lean
  const keys = Object.keys(state.days).sort();
  if (keys.length > 35) {
    const trimmedDays: Record<string, DailyRecapRecord> = {};
    for (const k of keys.slice(keys.length - 35)) {
      trimmedDays[k] = state.days[k];
    }
    state = { ...state, days: trimmedDays };
  }
  await AsyncStorage.setItem(KEY_RECAP_STATE, JSON.stringify(state));
}

export function applyMissionCompletionToState(
  prev: RecapState,
  params: {
    missions: MissionStep[];
    source: MissionSource;
    elapsedSecs?: number;
    now?: Date;
    won?: boolean;
    currentStreak?: number;
  }
): RecapState {
  const now = params.now ?? new Date();
  const key = formatLocalDateKey(now);
  const curDay: DailyRecapRecord = { ...createEmptyRecord(), ...(prev.days[key] ?? {}) };
  const curTotals: DailyRecapRecord = { ...createEmptyRecord(), ...prev.totals };

  for (const step of params.missions) {
    if (step.config.type === 'pose_exercise') {
      const amt = Math.max(0, Math.round(step.config.target));
      if (step.config.exercise === 'pushups') {
        curDay.pushups += amt;
        curTotals.pushups += amt;
      } else if (step.config.exercise === 'chair_dips') {
        curDay.chair_dips += amt;
        curTotals.chair_dips += amt;
      } else if (step.config.exercise === 'squats') {
        curDay.squats += amt;
        curTotals.squats += amt;
      } else if (step.config.exercise === 'situps') {
        curDay.situps += amt;
        curTotals.situps += amt;
      } else if (step.config.exercise === 'jumping_jacks') {
        curDay.jumping_jacks += amt;
        curTotals.jumping_jacks += amt;
      } else if (step.config.exercise === 'plank_seconds') {
        curDay.plank_seconds += amt;
        curTotals.plank_seconds += amt;
      } else if (step.config.exercise === 'high_knees') {
        curDay.high_knees += amt;
        curTotals.high_knees += amt;
      } else if (step.config.exercise === 'lunges') {
        curDay.lunges += amt;
        curTotals.lunges += amt;
      } else if (step.config.exercise === 'burpees') {
        curDay.burpees += amt;
        curTotals.burpees += amt;
      } else if (step.config.exercise === 'wall_sit_seconds') {
        curDay.wall_sit_seconds += amt;
        curTotals.wall_sit_seconds += amt;
      }
    }
  }

  if (params.source === 'alarm') {
    curDay.alarms_completed += 1;
    curTotals.alarms_completed += 1;
  } else if (params.source === 'quick') {
    curDay.quick_completed += 1;
    curTotals.quick_completed += 1;
  } else if (params.source === 'daily_drop') {
    curDay.daily_drops_completed += 1;
    curTotals.daily_drops_completed += 1;
  } else if (params.source === 'friend') {
    curDay.friend_completed += 1;
    curTotals.friend_completed += 1;
  } else if (params.source === 'duel') {
    if (params.won === false) {
      curDay.duels_lost += 1;
      curTotals.duels_lost += 1;
    } else {
      curDay.duels_won += 1;
      curTotals.duels_won += 1;
    }
  } else if (params.source === 'redemption') {
    curDay.lockdowns_redeemed += 1;
    curTotals.lockdowns_redeemed += 1;
  }

  const dayReps = computeDayReps(curDay);
  const hour = now.getHours();
  const prevPrs = prev.prs;
  const elapsedRounded =
    typeof params.elapsedSecs === 'number' && params.elapsedSecs > 0
      ? Math.max(1, Math.round(params.elapsedSecs))
      : null;

  const prs: PersonalRecords = {
    best_day_pushups: Math.max(prevPrs.best_day_pushups, curDay.pushups),
    best_day_total_reps: Math.max(prevPrs.best_day_total_reps, dayReps),
    fastest_challenge_secs:
      elapsedRounded === null
        ? prevPrs.fastest_challenge_secs
        : prevPrs.fastest_challenge_secs === null
          ? elapsedRounded
          : Math.min(prevPrs.fastest_challenge_secs, elapsedRounded),
    earliest_wake_hour:
      params.source === 'alarm'
        ? prevPrs.earliest_wake_hour === null
          ? hour
          : Math.min(prevPrs.earliest_wake_hour, hour)
        : prevPrs.earliest_wake_hour,
    best_streak: Math.max(prevPrs.best_streak, params.currentStreak ?? 0),
  };

  return {
    days: { ...prev.days, [key]: curDay },
    totals: curTotals,
    prs,
  };
}

export async function recordMissionCompletion(params: {
  missions: MissionStep[];
  source: MissionSource;
  elapsedSecs?: number;
  now?: Date;
  won?: boolean;
  currentStreak?: number;
}): Promise<RecapState> {
  const prev = await loadRecapState();
  const next = applyMissionCompletionToState(prev, params);
  await saveRecapState(next);
  return next;
}

export async function recordChallengeFailure(
  source: 'alarm' | 'friend' | 'duel',
  now = new Date()
): Promise<RecapState> {
  const prev = await loadRecapState();
  const key = formatLocalDateKey(now);
  const curDay: DailyRecapRecord = { ...createEmptyRecord(), ...(prev.days[key] ?? {}) };
  const curTotals: DailyRecapRecord = { ...createEmptyRecord(), ...prev.totals };

  if (source === 'duel') {
    curDay.duels_lost += 1;
    curTotals.duels_lost += 1;
  } else {
    curDay.friend_failed += 1;
    curTotals.friend_failed += 1;
  }

  const next: RecapState = {
    days: { ...prev.days, [key]: curDay },
    totals: curTotals,
    prs: prev.prs,
  };
  await saveRecapState(next);
  return next;
}
