import { SharedAlarm } from './types';

export interface NextAlarmOccurrence {
  alarm: SharedAlarm;
  triggerAt: Date;
  minutesUntil: number;
  hoursLeft: number;
  minsLeft: number;
}

export interface BedtimeSuggestion {
  cycles: number;
  hoursLabel: string;
  timeStr: string;
}

export function findNextAlarmOccurrence(
  alarms: SharedAlarm[],
  now = new Date()
): NextAlarmOccurrence | null {
  const enabled = alarms.filter((a) => a.enabled);
  if (enabled.length === 0) return null;

  let bestAlarm: SharedAlarm | null = null;
  let bestDate: Date | null = null;

  for (const alarm of enabled) {
    const repeat = alarm.repeat_days ?? [];
    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const candidate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + dayOffset,
        alarm.hour,
        alarm.minute,
        0,
        0
      );
      if (candidate.getTime() <= now.getTime()) continue;
      if (repeat.length > 0 && !repeat.includes(candidate.getDay())) continue;
      if (!bestDate || candidate.getTime() < bestDate.getTime()) {
        bestDate = candidate;
        bestAlarm = alarm;
      }
      break;
    }
  }

  if (!bestAlarm || !bestDate) return null;
  const totalMins = Math.max(1, Math.ceil((bestDate.getTime() - now.getTime()) / 60_000));
  return {
    alarm: bestAlarm,
    triggerAt: bestDate,
    minutesUntil: totalMins,
    hoursLeft: Math.floor(totalMins / 60),
    minsLeft: totalMins % 60,
  };
}

/**
 * Computes ideal sleep-cycle bedtimes (6 cycles = 9h, 5 cycles = 7.5h, 4 cycles = 6h)
 * including a 15-minute fall-asleep buffer.
 */
export function computeOptimalBedtimes(wakeHour: number, wakeMinute: number): BedtimeSuggestion[] {
  const wakeTotalMins = ((wakeHour % 24) * 60) + (wakeMinute % 60);
  const cyclesList: Array<{ cycles: number; hoursLabel: string }> = [
    { cycles: 6, hoursLabel: '9h' },
    { cycles: 5, hoursLabel: '7.5h' },
    { cycles: 4, hoursLabel: '6h' },
  ];

  return cyclesList.map(({ cycles, hoursLabel }) => {
    const sleepMins = cycles * 90 + 15;
    const raw = (wakeTotalMins - sleepMins) % 1440;
    const normalized = raw < 0 ? raw + 1440 : raw;
    const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
    const mm = String(normalized % 60).padStart(2, '0');
    return {
      cycles,
      hoursLabel,
      timeStr: `${hh}:${mm}`,
    };
  });
}
