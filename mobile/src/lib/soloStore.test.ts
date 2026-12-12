import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySoloRaceOutcome,
  buildLocalSoloRace,
  createDefaultSoloProfile,
  loadSoloAlarms,
  loadSoloPunishments,
  redeemSoloPunishment,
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
});
