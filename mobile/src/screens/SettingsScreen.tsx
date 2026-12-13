import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BellOff, Check, Globe, LogOut, Music, Shield } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import {
  getDefaultAlarmRingtone,
  getPermissionsStatus,
  NativePermissionsStatus,
  pickSystemRingtone,
  requestPermission,
} from '../lib/nativeBlocker';
import { loadDefaultRingtone, saveDefaultRingtone } from '../lib/soloStore';
import { FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';

interface Props {
  serverUrl: string;
  username: string;
  isOfflineMode?: boolean;
  onSaveServerUrl: (url: string) => void;
  onEmergencyStopAlarms: () => Promise<void>;
  onSignOut: () => void;
}

export function SettingsScreen({
  serverUrl,
  isOfflineMode = false,
  onSaveServerUrl,
  onEmergencyStopAlarms,
  onSignOut,
}: Props) {
  const { t, lang, setLang } = useI18n();
  const [url, setUrl] = useState(serverUrl);
  const [savedMsg, setSavedMsg] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [perms, setPerms] = useState<NativePermissionsStatus | null>(null);
  const [ringtoneUri, setRingtoneUri] = useState('default');
  const [ringtoneTitle, setRingtoneTitle] = useState('Phone Default Alarm');

  const loadPerms = () => {
    getPermissionsStatus().then(setPerms).catch(() => {});
  };

  useEffect(() => {
    loadPerms();
    loadDefaultRingtone()
      .then(async (saved) => {
        if (saved?.uri) {
          setRingtoneUri(saved.uri);
          setRingtoneTitle(saved.title);
          return;
        }
        const sys = await getDefaultAlarmRingtone();
        setRingtoneUri(sys.uri);
        setRingtoneTitle(sys.title);
      })
      .catch(() => {});
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <FadeSlideView>
        <Text style={styles.title}>{t.settings.title}</Text>
      </FadeSlideView>

      {/* Language */}
      <FadeSlideView delay={40} style={UI.cardElevated}>
        <View style={[styles.row, { marginBottom: 12 }]}>
          <Globe size={18} color={COLORS.mint} />
          <Text style={styles.cardTitle}>{t.settings.language}</Text>
        </View>
        <SlidingTabBar
          variant="segment"
          activeKey={lang}
          onSelect={setLang}
          items={[
            { key: 'en', label: t.settings.english },
            { key: 'sr', label: t.settings.serbian },
          ]}
        />
      </FadeSlideView>

      {/* Default System Alarm Ringtone */}
      <FadeSlideView delay={80} style={UI.cardElevated}>
        <View style={styles.ringtoneHeader}>
          <View style={styles.ringtoneIconCircle}>
            <Music size={18} color={COLORS.mint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{t.settings.defaultRingtoneTitle}</Text>
            <Text style={styles.subNote}>{t.settings.defaultRingtoneSub}</Text>
          </View>
        </View>
        <View style={styles.ringtoneFooter}>
          <Text style={styles.ringtoneValue} numberOfLines={1}>
            ♪ {ringtoneTitle}
          </Text>
          <SpringButton
            style={[UI.secondaryBtn, { paddingVertical: 9, paddingHorizontal: 14 }]}
            onPress={async () => {
              const picked = await pickSystemRingtone(ringtoneUri);
              if (picked) {
                setRingtoneUri(picked.uri);
                setRingtoneTitle(picked.title);
                await saveDefaultRingtone(picked);
              }
            }}
          >
            <Text style={UI.secondaryBtnText}>{t.settings.changeRingtoneBtn}</Text>
          </SpringButton>
        </View>
      </FadeSlideView>

      {/* Permissions */}
      <FadeSlideView delay={120} style={UI.cardElevated}>
        <View style={styles.row}>
          <Shield size={18} color={COLORS.mint} />
          <Text style={styles.cardTitle}>{t.settings.permissionsTitle}</Text>
        </View>
        <Text style={styles.subNote}>{t.settings.androidPermissionsSub}</Text>
        {perms && (
          <View style={{ gap: 8, marginTop: 12 }}>
            {(
              [
                ['camera', t.permissions.cameraTitle, perms.camera],
                ['microphone', t.permissions.micTitle, perms.microphone],
                ['notifications', t.permissions.notifTitle, perms.notifications],
                ['exact_alarm', t.permissions.exactAlarmTitle, perms.exactAlarm],
                ['usage_stats', t.permissions.usageTitle, perms.usageStats],
                ['overlay', t.permissions.overlayTitle, perms.overlay],
              ] as const
            ).map(([k, lbl, ok]) => (
              <View key={k} style={styles.permRow}>
                <Text style={{ color: COLORS.text, fontSize: 13, flex: 1 }} numberOfLines={1}>
                  {lbl}
                </Text>
                <SpringButton
                  style={[UI.pill, ok && { borderColor: COLORS.mint, backgroundColor: COLORS.mintSoft }]}
                  onPress={async () => {
                    await requestPermission(k);
                    loadPerms();
                  }}
                >
                  <Text
                    style={{
                      color: ok ? COLORS.mint : COLORS.amber,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    {ok ? t.settings.granted : t.settings.requestBtn}
                  </Text>
                </SpringButton>
              </View>
            ))}
          </View>
        )}
      </FadeSlideView>

      {/* Alarm Failsafe */}
      <FadeSlideView delay={140} style={UI.cardElevated}>
        <View style={styles.row}>
          <BellOff size={18} color={COLORS.crimson} />
          <Text style={styles.cardTitle}>{t.settings.alarmSafetyTitle}</Text>
        </View>
        <Text style={styles.subNote}>{t.settings.alarmSafetySub}</Text>
        <SpringButton
          style={[UI.dangerBtn, { marginTop: 12 }]}
          onPress={async () => {
            await onEmergencyStopAlarms();
            setResetDone(true);
            setTimeout(() => setResetDone(false), 2500);
          }}
        >
          {resetDone ? (
            <Check size={16} color={COLORS.mint} />
          ) : (
            <BellOff size={16} color={COLORS.crimson} />
          )}
          <Text style={{ color: resetDone ? COLORS.mint : COLORS.crimson, fontWeight: '800', fontSize: 13 }}>
            {resetDone ? t.settings.emergencyResetDone : t.settings.emergencyResetBtn}
          </Text>
        </SpringButton>
      </FadeSlideView>

      {/* Backend Server URL (Online Mode) */}
      {!isOfflineMode && (
        <FadeSlideView delay={150} style={UI.card}>
          <Text style={styles.cardTitle}>{t.settings.serverUrl}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TextInput
              style={[UI.input, { flex: 1 }]}
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
            />
            <SpringButton
              style={UI.secondaryBtn}
              onPress={() => {
                onSaveServerUrl(url.trim());
                setSavedMsg(true);
                setTimeout(() => setSavedMsg(false), 1500);
              }}
            >
              {savedMsg ? (
                <Check size={16} color={COLORS.mint} />
              ) : (
                <Text style={UI.secondaryBtnText}>{t.settings.saveServer}</Text>
              )}
            </SpringButton>
          </View>
        </FadeSlideView>
      )}

      <SpringButton style={isOfflineMode ? UI.secondaryBtn : UI.dangerBtn} onPress={onSignOut}>
        <LogOut size={16} color={isOfflineMode ? COLORS.text : COLORS.crimson} />
        <Text style={{ color: isOfflineMode ? COLORS.text : COLORS.crimson, fontWeight: '800' }}>
          {isOfflineMode ? t.solo.switchOnlineBtn : t.settings.signOut}
        </Text>
      </SpringButton>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 42 },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800', flex: 1 },
  subNote: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  ringtoneHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ringtoneIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: 'rgba(46,229,181,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringtoneFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  ringtoneValue: { color: COLORS.mint, fontSize: 13, fontWeight: '900', flex: 1 },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
});
