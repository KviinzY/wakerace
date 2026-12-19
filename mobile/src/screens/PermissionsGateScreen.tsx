import React, { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Globe, RefreshCw, ShieldAlert } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import {
  getPermissionsStatus,
  NativePermissionsStatus,
  requestPermission,
} from '../lib/nativeBlocker';
import { FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  onAllGranted: () => void;
}

interface PermItem {
  key: 'camera' | 'microphone' | 'notifications' | 'exact_alarm' | 'usage_stats' | 'overlay';
  title: string;
  desc: string;
  granted: boolean;
}

export function PermissionsGateScreen({ onAllGranted }: Props) {
  const { t, lang, setLang } = useI18n();
  const [status, setStatus] = useState<NativePermissionsStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const checkPerms = useCallback(async () => {
    try {
      const res = await getPermissionsStatus();
      setStatus(res);
      const allReady =
        res.camera &&
        res.microphone &&
        res.notifications &&
        res.exactAlarm &&
        res.usageStats &&
        res.overlay;
      if (allReady) {
        onAllGranted();
      }
    } catch {}
  }, [onAllGranted]);

  useEffect(() => {
    checkPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkPerms();
      }
    });
    return () => sub.remove();
  }, [checkPerms]);

  const items: PermItem[] = status
    ? [
        {
          key: 'camera',
          title: t.permissions.cameraTitle,
          desc: t.permissions.cameraDesc,
          granted: status.camera,
        },
        {
          key: 'microphone',
          title: t.permissions.micTitle,
          desc: t.permissions.micDesc,
          granted: status.microphone,
        },
        {
          key: 'notifications',
          title: t.permissions.notifTitle,
          desc: t.permissions.notifDesc,
          granted: status.notifications,
        },
        {
          key: 'exact_alarm',
          title: t.permissions.exactAlarmTitle,
          desc: t.permissions.exactAlarmDesc,
          granted: status.exactAlarm,
        },
        {
          key: 'usage_stats',
          title: t.permissions.usageTitle,
          desc: t.permissions.usageDesc,
          granted: status.usageStats,
        },
        {
          key: 'overlay',
          title: t.permissions.overlayTitle,
          desc: t.permissions.overlayDesc,
          granted: status.overlay,
        },
      ]
    : [];

  const grantedCount = items.filter((i) => i.granted).length;
  const totalCount = items.length || 6;
  const allDone = items.length > 0 && grantedCount === items.length;
  const firstPending = items.find((i) => !i.granted);

  const handleGrant = async (key: PermItem['key']) => {
    setBusy(true);
    try {
      await requestPermission(key);
      await checkPerms();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideView style={styles.topRow}>
        <View style={styles.badge}>
          <ShieldAlert size={15} color="#FFFFFF" />
          <Text style={styles.badgeText}>
            {grantedCount} / {totalCount} {t.permissions.progressLabel}
          </Text>
        </View>
        <SpringButton style={UI.pill} onPress={() => setLang(lang === 'en' ? 'sr' : 'en')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Globe size={13} color={COLORS.mint} />
            <Text style={{ color: COLORS.text, fontSize: 12, fontWeight: '700' }}>
              {lang === 'en' ? 'EN / SR' : 'SR / EN'}
            </Text>
          </View>
        </SpringButton>
      </FadeSlideView>

      <FadeSlideView delay={40} style={{ gap: 6 }}>
        <Text style={styles.title}>{t.permissions.title}</Text>
        <Text style={styles.sub}>{t.permissions.subtitle}</Text>
      </FadeSlideView>

      <FadeSlideView delay={80} style={{ gap: 10 }}>
        {items.map((item) => (
          <View
            key={item.key}
            style={[
              UI.card,
              styles.row,
              item.granted && { borderColor: 'rgba(46, 229, 181, 0.45)', backgroundColor: COLORS.mintSoft },
            ]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowDesc}>{item.desc}</Text>
            </View>
            {item.granted ? (
              <CheckCircle2 size={22} color={COLORS.mint} />
            ) : (
              <SpringButton
                style={UI.secondaryBtn}
                disabled={busy}
                onPress={() => handleGrant(item.key)}
              >
                <Text style={UI.secondaryBtnText}>{t.settings.requestBtn}</Text>
              </SpringButton>
            )}
          </View>
        ))}
      </FadeSlideView>

      <FadeSlideView delay={120} style={{ gap: 10, marginTop: 4 }}>
        {allDone ? (
          <SpringButton style={UI.mintBtn} onPress={onAllGranted}>
            <Text style={UI.mintBtnText}>{t.permissions.continueBtn}</Text>
          </SpringButton>
        ) : (
          firstPending && (
            <SpringButton
              style={UI.primaryBtn}
              disabled={busy}
              onPress={() => handleGrant(firstPending.key)}
            >
              <Text style={UI.primaryBtnText}>
                {t.permissions.grantNextBtn}: {firstPending.title}
              </Text>
            </SpringButton>
          )
        )}

        <SpringButton style={UI.secondaryBtn} onPress={checkPerms}>
          <RefreshCw size={15} color={COLORS.text} />
          <Text style={UI.secondaryBtnText}>{t.permissions.recheckBtn}</Text>
        </SpringButton>
      </FadeSlideView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 18, gap: 16, paddingBottom: 36 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  sub: { color: COLORS.textMuted, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  rowDesc: { color: COLORS.textMuted, fontSize: 12, lineHeight: 17 },
});
