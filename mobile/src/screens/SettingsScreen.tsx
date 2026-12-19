import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BellOff, Check, Clock, Globe, LogOut, Minus, Music, Plus, Shield, Volume2 } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { isCoachAudioEnabled, loadCoachAudioPref, setCoachAudioEnabled } from '../lib/alarmAudio';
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
  activeStartHour?: number;
  activeEndHour?: number;
  onSaveActiveHours?: (startHour: number, endHour: number) => Promise<void>;
  onSaveServerUrl: (url: string) => void;
  onEmergencyStopAlarms: () => Promise<void>;
  onSignOut: () => void;
}

const MIN_ACTIVE_HOURS = 4;

export function computeActiveWindowHours(startHour: number, endHour: number): number {
  if (startHour === 0 && endHour >= 24) return 24;
  const s = ((startHour % 24) + 24) % 24;
  if (endHour >= 24) return 24 - s;
  const e = ((endHour % 24) + 24) % 24;
  if (e > s) return e - s;
  if (e < s) return 24 - s + e;
  return 0;
}

export function SettingsScreen({
  serverUrl,
  isOfflineMode = false,
  activeStartHour = 0,
  activeEndHour = 24,
  onSaveActiveHours,
  onSaveServerUrl,
  onEmergencyStopAlarms,
  onSignOut,
}: Props) {
  const { t, lang, setLang } = useI18n();
  const [url, setUrl] = useState(serverUrl);
  const [savedMsg, setSavedMsg] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const isDefaultOff = activeStartHour === 0 && activeEndHour >= 24;
  const [activeHoursEnabled, setActiveHoursEnabled] = useState(!isDefaultOff);
  const [startHour, setStartHour] = useState(isDefaultOff ? 8 : activeStartHour);
  const [endHour, setEndHour] = useState(isDefaultOff ? 22 : activeEndHour);
  const [hoursSaved, setHoursSaved] = useState(false);
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [coachAudio, setCoachAudio] = useState(() => isCoachAudioEnabled());
  const [perms, setPerms] = useState<NativePermissionsStatus | null>(null);
  const [ringtoneUri, setRingtoneUri] = useState('default');
  const [ringtoneTitle, setRingtoneTitle] = useState('Phone Default Alarm');

  const activeHoursSpan = computeActiveWindowHours(startHour, endHour);
  const hoursTooShort = activeHoursSpan < MIN_ACTIVE_HOURS;

  useEffect(() => {
    const off = activeStartHour === 0 && activeEndHour >= 24;
    setActiveHoursEnabled(!off);
    if (!off) {
      setStartHour(activeStartHour);
      setEndHour(activeEndHour);
    }
  }, [activeStartHour, activeEndHour]);

  const loadPerms = () => {
    getPermissionsStatus().then(setPerms).catch(() => {});
  };

  useEffect(() => {
    loadPerms();
    loadCoachAudioPref().then(setCoachAudio).catch(() => {});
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

      {/* AI Coach Audio Cues */}
      <FadeSlideView delay={90} style={UI.cardElevated}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Volume2 size={18} color={COLORS.mint} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{t.settings.coachAudioTitle}</Text>
            <Text style={styles.subNote}>{t.settings.coachAudioSub}</Text>
          </View>
          <Switch
            value={coachAudio}
            onValueChange={(val) => {
              setCoachAudio(val);
              void setCoachAudioEnabled(val);
            }}
            trackColor={{ false: '#D7D0C4', true: COLORS.mint }}
            thumbColor="#FFFFFF"
          />
        </View>
      </FadeSlideView>

      {/* Friend Active Hours (DND Protection — Off by default) */}
      {!isOfflineMode && onSaveActiveHours && (
        <FadeSlideView delay={100} style={UI.cardElevated}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Clock size={18} color={COLORS.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t.settings.activeHoursTitle}</Text>
              <Text style={styles.subNote}>
                {activeHoursEnabled ? t.settings.activeHoursSub : t.settings.activeHoursOffLabel}
              </Text>
            </View>
            <Switch
              value={activeHoursEnabled}
              onValueChange={async (enabled) => {
                setHoursError(null);
                setActiveHoursEnabled(enabled);
                if (!enabled) {
                  try {
                    await onSaveActiveHours(0, 24);
                    setHoursSaved(true);
                    setTimeout(() => setHoursSaved(false), 1600);
                  } catch {}
                } else {
                  const nextS = startHour === 0 && endHour >= 24 ? 8 : startHour;
                  const nextE = startHour === 0 && endHour >= 24 ? 22 : endHour;
                  setStartHour(nextS);
                  setEndHour(nextE);
                  try {
                    await onSaveActiveHours(nextS, nextE);
                    setHoursSaved(true);
                    setTimeout(() => setHoursSaved(false), 1600);
                  } catch {}
                }
              }}
              trackColor={{ false: '#D7D0C4', true: COLORS.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {activeHoursEnabled && (
            <>
              <View style={styles.hoursRow}>
                <View style={styles.hourCtrl}>
                  <Text style={styles.hourLbl}>{t.settings.activeHoursFrom}</Text>
                  <View style={styles.hourBtns}>
                    <SpringButton
                      style={styles.hourBtn}
                      onPress={() => setStartHour((h) => (h + 23) % 24)}
                    >
                      <Minus size={14} color={COLORS.text} />
                    </SpringButton>
                    <Text style={styles.hourVal}>{String(startHour).padStart(2, '0')}:00</Text>
                    <SpringButton
                      style={styles.hourBtn}
                      onPress={() => setStartHour((h) => (h + 1) % 24)}
                    >
                      <Plus size={14} color={COLORS.text} />
                    </SpringButton>
                  </View>
                </View>
                <View style={styles.hourCtrl}>
                  <Text style={styles.hourLbl}>{t.settings.activeHoursTo}</Text>
                  <View style={styles.hourBtns}>
                    <SpringButton
                      style={styles.hourBtn}
                      onPress={() => setEndHour((h) => (h <= 1 ? 24 : h - 1))}
                    >
                      <Minus size={14} color={COLORS.text} />
                    </SpringButton>
                    <Text style={styles.hourVal}>{String(endHour).padStart(2, '0')}:00</Text>
                    <SpringButton
                      style={styles.hourBtn}
                      onPress={() => setEndHour((h) => (h >= 24 ? 1 : h + 1))}
                    >
                      <Plus size={14} color={COLORS.text} />
                    </SpringButton>
                  </View>
                </View>
              </View>
              <View
                style={{
                  marginTop: 10,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: hoursTooShort ? 'rgba(220,53,69,0.45)' : 'rgba(22,156,107,0.35)',
                  backgroundColor: hoursTooShort ? COLORS.crimsonSoft : COLORS.mintSoft,
                }}
              >
                <Text
                  style={{
                    color: hoursTooShort ? COLORS.crimson : COLORS.mint,
                    fontSize: 12,
                    fontWeight: '800',
                    textAlign: 'center',
                  }}
                >
                  {hoursTooShort
                    ? t.settings.activeHoursMinError
                    : `${t.settings.activeHoursSummary}: ${activeHoursSpan}h · ${t.settings.activeHoursProtected}: ${24 - activeHoursSpan}h`}
                </Text>
              </View>
              {hoursError && (
                <Text style={{ color: COLORS.crimson, fontSize: 12, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>
                  {hoursError}
                </Text>
              )}
              <SpringButton
                style={[UI.secondaryBtn, { marginTop: 10 }]}
                disabled={hoursTooShort}
                onPress={async () => {
                  setHoursError(null);
                  try {
                    await onSaveActiveHours(startHour, endHour);
                    setHoursSaved(true);
                    setTimeout(() => setHoursSaved(false), 1800);
                  } catch (e: any) {
                    setHoursError(e?.message || t.settings.activeHoursMinError);
                  }
                }}
              >
                {hoursSaved ? (
                  <Check size={15} color={COLORS.mint} />
                ) : (
                  <Clock size={15} color={COLORS.primary} />
                )}
                <Text style={[UI.secondaryBtnText, hoursSaved && { color: COLORS.mint }]}>
                  {hoursSaved ? t.settings.hoursSavedMsg : t.settings.saveHoursBtn}
                </Text>
              </SpringButton>
            </>
          )}
        </FadeSlideView>
      )}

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
  hoursRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  hourCtrl: {
    flex: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    gap: 6,
    alignItems: 'center',
  },
  hourLbl: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  hourBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hourBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourVal: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
});
