import { describe, expect, it } from 'vitest';
import { computeOptimalBedtimes, findNextAlarmOccurrence } from './alarmTime';
import { SharedAlarm } from './types';

function makeAlarm(hour: number, minute: number, repeat_days: number[], enabled = true): SharedAlarm {
  return {
    id: `${hour}:${minute}`,
    room_id: 'r1',
    title: 'Test Alarm',
    hour,
    minute,
    repeat_days,
    timezone_mode: 'local_time',
    enabled,
    sound: 'apple_radar',
    fade_in_secs: 10,
    lock_window_minutes: 0,
    race_timeout_minutes: 15,
    wake_up_check_minutes: null,
    missions: [],
    loser_rule: { type: 'dnf_only' },
    punishments: [],
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('alarmTime helpers', () => {
  it('finds soonest enabled alarm across today and future weekdays', () => {
    // Friday Dec 18, 2026 22:10
    const now = new Date(2026, 11, 18, 22, 10, 0);
    const monOnly = makeAlarm(6, 30, [1]);
    const daily7am = makeAlarm(7, 0, [0, 1, 2, 3, 4, 5, 6]);
    const disabledEarlier = makeAlarm(22, 20, [], false);

    const next = findNextAlarmOccurrence([monOnly, daily7am, disabledEarlier], now);
    expect(next).not.toBeNull();
    expect(next?.alarm.id).toBe('7:0');
    expect(next?.hoursLeft).toBe(8);
    expect(next?.minsLeft).toBe(50);
  });

  it('computes 90-min sleep cycle bedtimes with 15-min fall-asleep buffer', () => {
    const tips = computeOptimalBedtimes(7, 0);
    expect(tips).toHaveLength(3);
    expect(tips[0]).toEqual({ cycles: 6, hoursLabel: '9h', timeStr: '21:45' });
    expect(tips[1]).toEqual({ cycles: 5, hoursLabel: '7.5h', timeStr: '23:15' });
    expect(tips[2]).toEqual({ cycles: 4, hoursLabel: '6h', timeStr: '00:45' });
  });
});
