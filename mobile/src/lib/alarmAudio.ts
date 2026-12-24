import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { AlarmSound } from './types';

const KEY_COACH_AUDIO = 'wakerace_coach_audio_enabled';
let coachAudioEnabled = true;

export function isCoachAudioEnabled(): boolean {
  return coachAudioEnabled;
}

export async function loadCoachAudioPref(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEY_COACH_AUDIO);
    if (raw === 'false') {
      coachAudioEnabled = false;
    } else if (raw === 'true') {
      coachAudioEnabled = true;
    }
  } catch {}
  return coachAudioEnabled;
}

export async function setCoachAudioEnabled(enabled: boolean): Promise<void> {
  coachAudioEnabled = enabled;
  try {
    await AsyncStorage.setItem(KEY_COACH_AUDIO, enabled ? 'true' : 'false');
  } catch {}
}

export interface AlarmSoundOption {
  id: AlarmSound;
  brand: 'Apple' | 'Samsung' | 'Classic';
  label: string;
  labelSr: string;
}

export const ALARM_SOUND_OPTIONS: AlarmSoundOption[] = [
  { id: 'apple_radar', brand: 'Apple', label: 'Apple Radar', labelSr: 'Apple Radar' },
  { id: 'apple_radial', brand: 'Apple', label: 'Apple Radial', labelSr: 'Apple Radial' },
  { id: 'apple_reflection', brand: 'Apple', label: 'Apple Reflection', labelSr: 'Apple Reflection' },
  {
    id: 'samsung_homecoming',
    brand: 'Samsung',
    label: 'Samsung Homecoming',
    labelSr: 'Samsung Homecoming',
  },
  {
    id: 'samsung_bixby',
    brand: 'Samsung',
    label: 'Samsung Bixby Alarm',
    labelSr: 'Samsung Bixby Alarm',
  },
  {
    id: 'samsung_morning_flower',
    brand: 'Samsung',
    label: 'Samsung Morning Flower',
    labelSr: 'Samsung Morning Flower',
  },
  { id: 'classic_bell', brand: 'Classic', label: 'Classic Bell', labelSr: 'Klasično Zvono' },
  { id: 'air_horn', brand: 'Classic', label: 'Air Horn', labelSr: 'Sirena' },
  { id: 'hairdryer_roar', brand: 'Classic', label: 'Hairdryer Roar', labelSr: 'Zvuk Fena' },
];

let activeTimer: ReturnType<typeof setInterval> | null = null;
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function scheduleNote(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  dur: number,
  type: OscillatorType,
  volume: number
) {
  const t = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playToneBurst(sound: AlarmSound, volume = 0.25) {
  const ctx = getCtx();
  if (!ctx) return;

  switch (sound) {
    case 'apple_radar':
      // Iconic 4-pulse crisp iPhone Radar ping
      [0, 0.13, 0.26, 0.39].forEach((off, i) => {
        scheduleNote(ctx, 880 + i * 20, off, 0.1, 'triangle', volume);
      });
      break;
    case 'apple_radial':
      // Apple Radial (default iOS alarm): warm ascending harmonic pluck pulses
      [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
        scheduleNote(ctx, f, i * 0.13, 0.26, 'sine', volume * 0.85);
      });
      break;
    case 'apple_reflection':
      // Apple Reflection gentle marimba cadence
      [659.25, 880.0, 783.99, 1046.5, 880.0].forEach((f, i) => {
        scheduleNote(ctx, f, i * 0.14, 0.22, 'sine', volume * 0.8);
      });
      break;
    case 'samsung_homecoming':
      // Samsung Homecoming signature warm melody
      [659.25, 587.33, 493.88, 587.33, 659.25, 783.99].forEach((f, i) => {
        scheduleNote(ctx, f, i * 0.14, 0.24, 'sine', volume * 0.9);
      });
      break;
    case 'samsung_bixby':
      // Samsung Bixby Alarm bright morning synth bell + gentle chord
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        scheduleNote(ctx, f, i * 0.11, 0.28, 'triangle', volume * 0.78);
      });
      scheduleNote(ctx, 1318.5, 0.46, 0.32, 'sine', volume * 0.65);
      break;
    case 'samsung_morning_flower':
      // Samsung Morning Flower bright arpeggio
      [523.25, 659.25, 783.99, 987.77, 1046.5, 783.99].forEach((f, i) => {
        scheduleNote(ctx, f, i * 0.12, 0.22, 'triangle', volume * 0.85);
      });
      break;
    case 'classic_bell':
      [0, 0.09, 0.18, 0.27, 0.36].forEach((off) => {
        scheduleNote(ctx, 1380, off, 0.08, 'sine', volume);
      });
      break;
    case 'air_horn':
      scheduleNote(ctx, 330, 0, 0.38, 'sawtooth', volume * 0.75);
      scheduleNote(ctx, 415, 0, 0.38, 'sawtooth', volume * 0.5);
      break;
    case 'hairdryer_roar': {
      const sr = ctx.sampleRate;
      const buf = ctx.createBuffer(1, Math.floor(sr * 0.55), sr);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * 0.7;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = volume * 0.85;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      break;
    }
  }
}

export function startAlarmLoop(sound: AlarmSound, fadeInSecs = 10) {
  stopAlarmLoop();
  let step = 0;
  const playStep = () => {
    step += 1;
    const ramp = fadeInSecs > 0 ? Math.min(1, step / Math.max(1, fadeInSecs)) : 1;
    playToneBurst(sound, 0.08 + ramp * 0.24);
  };
  playStep();
  activeTimer = setInterval(playStep, 900);
}

export function stopAlarmLoop() {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

export function playCoachCue(kind: 'rep' | 'milestone' | 'complete') {
  if (!coachAudioEnabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (kind === 'rep') {
    scheduleNote(ctx, 880, 0, 0.08, 'sine', 0.16);
    scheduleNote(ctx, 1320, 0.06, 0.1, 'sine', 0.18);
  } else if (kind === 'milestone') {
    scheduleNote(ctx, 784, 0, 0.09, 'triangle', 0.18);
    scheduleNote(ctx, 1046.5, 0.08, 0.1, 'triangle', 0.2);
    scheduleNote(ctx, 1318.5, 0.16, 0.15, 'sine', 0.22);
  } else {
    scheduleNote(ctx, 659.25, 0, 0.09, 'sine', 0.2);
    scheduleNote(ctx, 880, 0.08, 0.09, 'sine', 0.2);
    scheduleNote(ctx, 1174.66, 0.16, 0.12, 'sine', 0.22);
    scheduleNote(ctx, 1567.98, 0.26, 0.22, 'sine', 0.24);
  }
}

export function playRepChime() {
  playCoachCue('rep');
}
