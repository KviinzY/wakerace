import { beforeEach, describe, expect, it, vi } from 'vitest';

const storeMap = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => storeMap.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      storeMap.set(k, v);
    }),
    removeItem: vi.fn(async (k: string) => {
      storeMap.delete(k);
    }),
  },
}));

import {
  applyMissionCompletionToState,
  computeDailyQuests,
  computeDayGrade,
  computeDayReps,
  computeUnlockedBadges,
  computeWeeklySyncPayload,
  computeXpAndRank,
  createEmptyRecapState,
  createEmptyRecord,
  getLast7Days,
  recordChallengeFailure,
  recordMissionCompletion,
} from './recapStore';

describe('recapStore', () => {
  beforeEach(() => {
    storeMap.clear();
  });

  it('tracks exercise reps, PRs, and day grades cleanly', () => {
    let state = createEmptyRecapState();
    const now = new Date(2026, 11, 18, 6, 30);

    state = applyMissionCompletionToState(state, {
      missions: [
        { id: 'm1', config: { type: 'pose_exercise', exercise: 'pushups', target: 35 } },
        { id: 'm2', config: { type: 'pose_exercise', exercise: 'plank_seconds', target: 50 } },
      ],
      source: 'alarm',
      elapsedSecs: 18,
      now,
      currentStreak: 4,
    });
    state = applyMissionCompletionToState(state, {
      missions: [
        { id: 'm3', config: { type: 'pose_exercise', exercise: 'squats', target: 30 } },
      ],
      source: 'quick',
      elapsedSecs: 15,
      now,
      currentStreak: 4,
    });

    const todayKey = '2026-12-18';
    const day = state.days[todayKey];
    expect(day.pushups).toBe(35);
    expect(day.squats).toBe(30);
    expect(day.plank_seconds).toBe(50);
    expect(computeDayReps(day)).toBe(75);
    expect(computeDayGrade(day)).toBe('S');
    expect(state.prs.fastest_challenge_secs).toBe(15);
    expect(state.prs.earliest_wake_hour).toBe(6);

    const badges = computeUnlockedBadges(state, 7);
    const earlyBird = badges.find((b) => b.id === 'early_bird');
    const speedDemon = badges.find((b) => b.id === 'speed_demon');
    const ironStreak = badges.find((b) => b.id === 'iron_streak');
    expect(earlyBird?.unlocked).toBe(true);
    expect(speedDemon?.unlocked).toBe(true);
    expect(ironStreak?.unlocked).toBe(true);
  });

  it('persists completions and failures and computes 7-day history + sync payload', async () => {
    const now = new Date(2026, 11, 18, 8, 15);
    await recordMissionCompletion({
      missions: [{ id: 'p1', config: { type: 'pose_exercise', exercise: 'chair_dips', target: 15 } }],
      source: 'friend',
      elapsedSecs: 25,
      now,
    });
    const afterFail = await recordChallengeFailure('duel', now);
    const days = getLast7Days(afterFail, now);
    expect(days).toHaveLength(7);
    expect(days[6].reps).toBe(15);

    const sync = computeWeeklySyncPayload(afterFail, now);
    expect(sync.today_reps).toBe(15);
    expect(sync.weekly_reps).toBe(15);
    expect(sync.weekly_points).toBeGreaterThan(0);

    const empty = createEmptyRecord();
    expect(computeDayGrade(empty)).toBe('C');
    empty.friend_failed = 1;
    expect(computeDayGrade(empty)).toBe('F');
  });

  it('computes daily quests completion and XP rank progression', () => {
    let state = createEmptyRecapState();
    const now = new Date(2026, 11, 18, 7, 0);
    state = applyMissionCompletionToState(state, {
      missions: [{ id: 'q1', config: { type: 'pose_exercise', exercise: 'pushups', target: 32 } }],
      source: 'alarm',
      now,
    });
    state = applyMissionCompletionToState(state, {
      missions: [{ id: 'q2', config: { type: 'pose_exercise', exercise: 'squats', target: 15 } }],
      source: 'quick',
      now,
    });

    const today = state.days['2026-12-18'];
    const quests = computeDailyQuests(today);
    expect(quests.every((q) => q.done)).toBe(true);

    const rank = computeXpAndRank(state);
    expect(rank.xp).toBeGreaterThan(150);
    expect(rank.level).toBeGreaterThanOrEqual(1);
    expect(rank.rankId).toBe('bronze');
  });
});
