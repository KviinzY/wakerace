import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Accelerometer, Pedometer } from 'expo-sensors';
import * as Location from 'expo-location';
import { Footprints, MapPin, Smartphone } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';

interface Props {
  kind: 'shake_phone' | 'step_walk' | 'gps_move';
  target: number;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}

export function SensorRunner({ kind, target, onProgress, onComplete }: Props) {
  const { t } = useI18n();
  const [val, setVal] = useState(0);
  const doneRef = useRef(false);

  const bump = (next: number) => {
    setVal(next);
    onProgress(Math.min(100, Math.round((next / Math.max(1, target)) * 100)));
    if (next >= target && !doneRef.current) {
      doneRef.current = true;
      onComplete();
    }
  };

  useEffect(() => {
    setVal(0);
    doneRef.current = false;

    if (Platform.OS === 'web') return;

    if (kind === 'shake_phone') {
      let lastShake = 0;
      Accelerometer.setUpdateInterval(100);
      const sub = Accelerometer.addListener(({ x, y, z }) => {
        const mag = Math.sqrt(x * x + y * y + z * z);
        const now = Date.now();
        if (mag > 1.85 && now - lastShake > 180) {
          lastShake = now;
          setVal((p) => {
            const next = p + 1;
            onProgress(Math.min(100, Math.round((next / target) * 100)));
            if (next >= target && !doneRef.current) {
              doneRef.current = true;
              onComplete();
            }
            return next;
          });
        }
      });
      return () => sub.remove();
    }

    if (kind === 'step_walk') {
      const sub = Pedometer.watchStepCount((res) => {
        bump(res.steps);
      });
      return () => sub.remove();
    }

    if (kind === 'gps_move') {
      let startLat: number | null = null;
      let startLon: number | null = null;
      let watchSub: Location.LocationSubscription | null = null;
      (async () => {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        watchSub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 2 },
          (loc) => {
            const { latitude, longitude } = loc.coords;
            if (startLat === null || startLon === null) {
              startLat = latitude;
              startLon = longitude;
              return;
            }
            const R = 6371000;
            const dLat = ((latitude - startLat) * Math.PI) / 180;
            const dLon = ((longitude - startLon) * Math.PI) / 180;
            const a =
              Math.sin(dLat / 2) ** 2 +
              Math.cos((startLat * Math.PI) / 180) *
                Math.cos((latitude * Math.PI) / 180) *
                Math.sin(dLon / 2) ** 2;
            const meters = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
            bump(meters);
          }
        );
      })();
      return () => watchSub?.remove();
    }
  }, [kind, target]);

  const icon =
    kind === 'shake_phone' ? (
      <Smartphone size={20} color={COLORS.cyan} />
    ) : kind === 'step_walk' ? (
      <Footprints size={20} color={COLORS.emerald} />
    ) : (
      <MapPin size={20} color={COLORS.amber} />
    );

  const label =
    kind === 'shake_phone'
      ? t.missions.shake_phone
      : kind === 'step_walk'
        ? t.missions.step_walk
        : t.missions.gps_move;

  const pct = Math.min(100, Math.round((val / Math.max(1, target)) * 100));

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        {icon}
        <Text style={styles.title}>{label}</Text>
        <Text style={styles.val}>
          {val} / {target}
          {kind === 'gps_move' ? 'm' : ''}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      <TouchableOpacity
        style={[UI.secondaryBtn, { marginTop: 14 }]}
        onPress={() => bump(val + Math.max(1, Math.ceil(target / 4)))}
      >
        <Text style={UI.secondaryBtnText}>
          Simulate +{Math.max(1, Math.ceil(target / 4))} (Test)
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  val: { color: COLORS.cyan, fontSize: 20, fontWeight: '900' },
  track: {
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: COLORS.emerald },
});
