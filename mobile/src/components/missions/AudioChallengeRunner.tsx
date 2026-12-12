import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Mic, Volume2 } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';
import { AudioChallengeMode } from '../../lib/types';

interface Props {
  mode: AudioChallengeMode;
  durationSecs: number;
  targetCount?: number | null;
  phrase?: string | null;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}

export function AudioChallengeRunner({
  mode,
  durationSecs,
  targetCount,
  phrase,
  onProgress,
  onComplete,
}: Props) {
  const { t } = useI18n();
  const [level, setLevel] = useState(0);
  const [holdSec, setHoldSec] = useState(0);
  const [claps, setClaps] = useState(0);
  const [simHolding, setSimHolding] = useState(false);
  const completedRef = useRef(false);

  const isCountMode = mode === 'clap_count';
  const targetVal = isCountMode ? (targetCount ?? 8) : Math.max(2, durationSecs);

  useEffect(() => {
    setHoldSec(0);
    setClaps(0);
    completedRef.current = false;
  }, [mode, durationSecs, targetCount]);

  // Web Audio live microphone RMS & peak detector
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastClapAt = 0;

    async function initMic() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
        ctx = new Ctor();
        const src = ctx!.createMediaStreamSource(stream);
        const analyser = ctx!.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        timer = setInterval(() => {
          if (cancelled || completedRef.current) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          const norm = Math.min(100, Math.round((avg / 95) * 100));
          setLevel(norm);

          if (isCountMode) {
            const now = Date.now();
            if (norm > 48 && now - lastClapAt > 250) {
              lastClapAt = now;
              setClaps((prev) => {
                const next = prev + 1;
                onProgress(Math.min(100, Math.round((next / targetVal) * 100)));
                if (next >= targetVal && !completedRef.current) {
                  completedRef.current = true;
                  onComplete();
                }
                return next;
              });
            }
          } else if (norm > 35) {
            setHoldSec((prev) => {
              const next = +(prev + 0.2).toFixed(1);
              onProgress(Math.min(100, Math.round((next / targetVal) * 100)));
              if (next >= targetVal && !completedRef.current) {
                completedRef.current = true;
                onComplete();
              }
              return next;
            });
          }
        }, 200);
      } catch {}
    }

    initMic();
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
      ctx?.close().catch(() => {});
    };
  }, [isCountMode, targetVal]);

  // Practice hold simulation timer
  useEffect(() => {
    if (!simHolding || isCountMode) return;
    const id = setInterval(() => {
      setLevel(82);
      setHoldSec((prev) => {
        const next = +(prev + 0.2).toFixed(1);
        onProgress(Math.min(100, Math.round((next / targetVal) * 100)));
        if (next >= targetVal && !completedRef.current) {
          completedRef.current = true;
          onComplete();
        }
        return next;
      });
    }, 200);
    return () => clearInterval(id);
  }, [simHolding, isCountMode, targetVal]);

  const title =
    mode === 'hairdryer_noise'
      ? t.missions.audio_hairdryer_noise
      : mode === 'running_water'
        ? t.missions.audio_running_water
        : mode === 'scream_peak'
          ? t.missions.audio_scream_peak
          : mode === 'clap_count'
            ? t.missions.audio_clap_count
            : t.missions.audio_voice_phrase;

  const currentVal = isCountMode ? claps : holdSec;
  const pct = Math.min(100, Math.round((currentVal / targetVal) * 100));

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Volume2 size={18} color={COLORS.violet} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.val}>
          {currentVal} / {targetVal}
          {isCountMode ? '' : 's'}
        </Text>
      </View>

      {mode === 'voice_phrase' && (
        <View style={styles.phraseBox}>
          <Text style={styles.phraseText}>"{phrase || 'I am awake and winning today!'}"</Text>
        </View>
      )}

      <View style={styles.meterWrap}>
        <Mic size={22} color={level > 35 ? COLORS.emerald : COLORS.textMuted} />
        <View style={styles.meterTrack}>
          <View style={[styles.meterFill, { width: `${level}%` }]} />
        </View>
        <Text style={styles.dbText}>{level}%</Text>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>

      {isCountMode ? (
        <TouchableOpacity
          style={[UI.secondaryBtn, { marginTop: 12 }]}
          onPress={() => {
            const next = claps + 1;
            setClaps(next);
            setLevel(90);
            onProgress(Math.min(100, Math.round((next / targetVal) * 100)));
            if (next >= targetVal && !completedRef.current) {
              completedRef.current = true;
              onComplete();
            }
          }}
        >
          <Text style={UI.secondaryBtnText}>+1 Clap (Test)</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={[UI.secondaryBtn, { marginTop: 12 }]}
          onPressIn={() => setSimHolding(true)}
          onPressOut={() => {
            setSimHolding(false);
            setLevel(0);
          }}
        >
          <Text style={UI.secondaryBtnText}>{t.race.practiceMicBtn}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  val: { color: COLORS.violet, fontSize: 20, fontWeight: '900' },
  phraseBox: {
    backgroundColor: COLORS.violetSoft,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  phraseText: { color: COLORS.text, fontWeight: '700', textAlign: 'center' },
  meterWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  meterTrack: {
    flex: 1,
    height: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  meterFill: { height: '100%', backgroundColor: COLORS.violet },
  dbText: { color: COLORS.textMuted, width: 38, textAlign: 'right', fontSize: 12 },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: COLORS.emerald },
});
