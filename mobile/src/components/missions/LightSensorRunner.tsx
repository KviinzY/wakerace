import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LightSensor } from 'expo-sensors';
import { Sun } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';

interface Props {
  minLux: number;
  durationSecs: number;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}

export function LightSensorRunner({ minLux, durationSecs, onProgress, onComplete }: Props) {
  const { t } = useI18n();
  const [lux, setLux] = useState(0);
  const [held, setHeld] = useState(0);
  const [simBright, setSimBright] = useState(false);
  const doneRef = useRef(false);

  const target = Math.max(3, durationSecs);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let sub: { remove: () => void } | null = null;
    try {
      LightSensor.setUpdateInterval(250);
      sub = LightSensor.addListener((data) => {
        setLux(Math.round(data.illuminance));
      });
    } catch {}
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (doneRef.current) return;
      const activeLux = simBright ? minLux + 180 : lux;
      if (activeLux >= minLux) {
        setHeld((prev) => {
          const next = +(prev + 0.25).toFixed(2);
          onProgress(Math.min(100, Math.round((next / target) * 100)));
          if (next >= target && !doneRef.current) {
            doneRef.current = true;
            onComplete();
          }
          return next;
        });
      }
    }, 250);
    return () => clearInterval(id);
  }, [lux, simBright, minLux, target]);

  const pct = Math.min(100, Math.round((held / target) * 100));

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Sun size={20} color={COLORS.amber} />
        <Text style={styles.title}>{t.missions.light_sensor}</Text>
        <Text style={styles.val}>
          {held.toFixed(1)}s / {target}s
        </Text>
      </View>
      <Text style={styles.sub}>
        Current Light: {simBright ? minLux + 180 : lux} lux (need {minLux}+ lux — turn on room lights or step into daylight!)
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      <TouchableOpacity
        style={[UI.secondaryBtn, { marginTop: 12 }]}
        onPressIn={() => setSimBright(true)}
        onPressOut={() => setSimBright(false)}
      >
        <Text style={UI.secondaryBtnText}>{t.race.practiceLightBtn}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  val: { color: COLORS.amber, fontSize: 18, fontWeight: '900' },
  sub: { color: COLORS.textMuted, fontSize: 13, marginBottom: 12 },
  track: {
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: COLORS.amber },
});
