import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySoloRaceOutcome,
  buildLocalSoloRace,
  buildQuickChallengeAlarm,
  createDefaultDailyDropsConfig,
  createDefaultSoloProfile,
  ensureScheduledDailyDrops,
  generateDropsForDate,
  loadDefaultRingtone,
  loadSoloAlarms,
  loadSoloPunishments,
  redeemSoloPunishment,
  saveDefaultRingtone,
  saveSoloAlarms,
  SOLO_ROOM_ID,
} from './soloStore';
import { SharedAlarm } from './types';

const memoryStorage = new Map<string, string>();

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      memoryStorage.set(key, val);
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
  },
}));

function makeSoloAlarm(): SharedAlarm {
  return {
    id: 'alarm-1',
    room_id: SOLO_ROOM_ID,
    title: '07:00 Morning Routine',
    hour: 7,
    minute: 0,
    repeat_days: [0, 1, 2, 3, 4, 5, 6],
    timezone_mode: 'local_time',
    enabled: true,
    sound: 'apple_radar',
    system_ringtone_uri: 'content://media/internal/audio/media/42',
    system_ringtone_title: 'Morning Flower',
    is_local_solo: true,
    fade_in_secs: 10,
    lock_window_minutes: 0,
    race_timeout_minutes: 15,
    wake_up_check_minutes: null,
    missions: [{ id: 'm1', config: { type: 'pose_exercise', exercise: 'pushups', target: 10 } }],
    loser_rule: { type: 'dnf_only' },
    punishments: [
      {
        type: 'phone_lockdown',
        duration_minutes: 60,
        allow_emergency_calls: true,
        redemption: { type: 'pose_exercise', exercise: 'pushups', target: 50 },
      },
      {
        type: 'app_block',
        apps: [
          {
            display_name: 'Instagram',
            android_package: 'com.instagram.android',
            ios_bundle_id: 'com.burbn.instagram',
            category: 'Social',
          },
        ],
        duration_mode: { mode: 'hours', hours: 3 },
        redemption: { type: 'pose_exercise', exercise: 'pushups', target: 30 },
      },
    ],
    created_at: new Date().toISOString(),
  };
}

describe('soloStore offline single-player engine', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it('persists local solo alarms with native ringtone metadata', async () => {
    const alarm = makeSoloAlarm();
    await saveSoloAlarms([alarm]);
    const loaded = await loadSoloAlarms();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].system_ringtone_title).toBe('Morning Flower');
    expect(loaded[0].is_local_solo).toBe(true);
  });

  it('builds a solo race without bots or server', () => {
    const user = createDefaultSoloProfile('Marko');
    const race = buildLocalSoloRace(makeSoloAlarm(), user);
    expect(race.room_id).toBe(SOLO_ROOM_ID);
    expect(race.participants).toHaveLength(1);
    expect(race.participants[0].username).toBe('Marko');
    expect(race.participants[0].total_steps).toBe(1);
  });

  it('awards wins, streak, and joker every 10th completion', async () => {
    const alarm = makeSoloAlarm();
    const user = { ...createDefaultSoloProfile('Marko'), completed_challenges: 9, vacation_passes: 0 };
    const { user: next, newPunishments } = await applySoloRaceOutcome(alarm, user, 'completed');
    expect(newPunishments).toHaveLength(0);
    expect(next.wins).toBe(1);
    expect(next.streak).toBe(1);
    expect(next.completed_challenges).toBe(10);
    expect(next.vacation_passes).toBe(1);
  });

  it('creates local phone_lockdown & app_block punishments on forfeit and redeems them', async () => {
    const alarm = makeSoloAlarm();
    const user = { ...createDefaultSoloProfile('Marko'), streak: 4 };
    const { user: next, newPunishments } = await applySoloRaceOutcome(alarm, user, 'forfeit');
    expect(next.streak).toBe(0);
    expect(next.losses).toBe(1);
    expect(newPunishments).toHaveLength(2);
    expect(newPunishments[0].config.type).toBe('phone_lockdown');
    expect(newPunishments[1].config.type).toBe('app_block');

    const loadedBefore = await loadSoloPunishments();
    expect(loadedBefore).toHaveLength(2);

    const remaining = await redeemSoloPunishment(newPunishments[0].id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].config.type).toBe('app_block');
  });

  it('generates randomized daily drops inside time window, spacing, and active days', () => {
    const cfg = {
      ...createDefaultDailyDropsConfig(),
      enabled: true,
      drops_per_day: 3,
      window_start_hour: 10,
      window_end_hour: 21,
      active_days: [0, 1, 2, 3, 4, 5, 6],
      mode: 'random_one' as const,
    };
    const date = new Date(2026, 11, 13, 8, 0, 0); // Sunday
    const drops = generateDropsForDate(cfg, date, 60, () => 0.42);
    expect(drops).toHaveLength(3);
    for (let i = 0; i < drops.length; i++) {
      expect(drops[i].hour).toBeGreaterThanOrEqual(10);
      expect(drops[i].hour).toBeLessThan(21);
      expect(drops[i].missions).toHaveLength(1);
      if (i > 0) {
        const diffMins = (drops[i].trigger_at_ms - drops[i - 1].trigger_at_ms) / 60_000;
        expect(diffMins).toBeGreaterThanOrEqual(60);
      }
    }

    const skippedDay = generateDropsForDate({ ...cfg, active_days: [1, 2, 3] }, date);
    expect(skippedDay).toHaveLength(0);

    const allMode = generateDropsForDate({ ...cfg, mode: 'all_missions' }, date);
    expect(allMode[0].missions).toHaveLength(cfg.missions.length);
  });

  it('ensures, rerolls, and disables scheduled daily drops cleanly', async () => {
    const cfg = {
      ...createDefaultDailyDropsConfig(),
      enabled: true,
      drops_per_day: 2,
      window_start_hour: 12,
      window_end_hour: 22,
    };
    const now = new Date(2026, 11, 13, 9, 0, 0);
    const first = await ensureScheduledDailyDrops(cfg, now, true);
    expect(first.drops.length).toBeGreaterThanOrEqual(2);

    const rerolled = await ensureScheduledDailyDrops({ ...cfg, drops_per_day: 1 }, now, true);
    expect(rerolled.cancelledIds.length).toBeGreaterThan(0);

    const disabled = await ensureScheduledDailyDrops({ ...cfg, enabled: false }, now);
    expect(disabled.drops).toHaveLength(0);
    expect(disabled.cancelledIds.length).toBeGreaterThan(0);
  });

  it('persists default ringtone preference and builds manual quick challenge alarms', async () => {
    await saveDefaultRingtone({ uri: 'content://alarm/custom', title: 'Bixby Custom' });
    const pref = await loadDefaultRingtone();
    expect(pref?.title).toBe('Bixby Custom');

    const quick = buildQuickChallengeAlarm(
      [{ id: 'q1', config: { type: 'pose_exercise', exercise: 'pushups', target: 15 } }],
      []
    );
    expect(quick.is_local_solo).toBe(true);
    expect(quick.missions[0].config.type).toBe('pose_exercise');
  });
});
