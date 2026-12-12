import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Copy, Globe, LogOut, Shield, Smartphone, Volume2 } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ALARM_SOUND_OPTIONS, playToneBurst } from '../lib/alarmAudio';
import {
  getPermissionsStatus,
  NativePermissionsStatus,
  requestPermission,
} from '../lib/nativeBlocker';
import { FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';

interface Props {
  serverUrl: string;
  username: string;
  isOfflineMode?: boolean;
  onSaveServerUrl: (url: string) => void;
  onSignOut: () => void;
}

const WEB_APP_URL = 'https://kviinzy.github.io/wakerace/';

export function SettingsScreen({
  serverUrl,
  username,
  isOfflineMode = false,
  onSaveServerUrl,
  onSignOut,
}: Props) {
  const { t, lang, setLang } = useI18n();
  const [url, setUrl] = useState(serverUrl);
  const [savedMsg, setSavedMsg] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'web' | 'status' | null>(null);
  const [perms, setPerms] = useState<NativePermissionsStatus | null>(null);

  const loadPerms = () => {
    getPermissionsStatus().then(setPerms).catch(() => {});
  };

  useEffect(() => {
    loadPerms();
  }, []);

  const cleanBaseUrl = (url.trim() || serverUrl).replace(/\/$/, '');
  const shortcutStatusUrl = `${cleanBaseUrl}/api/ios-shortcut/status/${encodeURIComponent(username || 'your-username')}`;

  const copyText = (key: 'web' | 'status', text: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideView>
        <Text style={styles.title}>{t.settings.title}</Text>
      </FadeSlideView>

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

      <FadeSlideView delay={80} style={UI.card}>
        <View style={styles.row}>
          <Volume2 size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>{t.settings.soundTest}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {ALARM_SOUND_OPTIONS.map((opt) => (
            <SpringButton key={opt.id} style={UI.pill} onPress={() => playToneBurst(opt.id)}>
              <Text style={{ color: COLORS.text, fontSize: 12, fontWeight: '700' }}>
                ▶ {lang === 'sr' ? opt.labelSr : opt.label}
              </Text>
            </SpringButton>
          ))}
        </View>
      </FadeSlideView>

      <FadeSlideView delay={120} style={UI.card}>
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

      {/* Free iPhone Setup via Apple Shortcuts */}
      <FadeSlideView delay={145} style={UI.card}>
        <View style={styles.row}>
          <Smartphone size={18} color={COLORS.cyan} />
          <Text style={styles.cardTitle}>
            {lang === 'sr'
              ? 'Besplatan iPhone Setup (Apple Shortcuts)'
              : 'Free iPhone Setup (Apple Shortcuts)'}
          </Text>
        </View>
        <Text style={styles.note}>
          {lang === 'sr'
            ? '1. Alarm okidač: Shortcuts → Automation → When Alarm is Stopped → Open URL:'
            : '1. Alarm Trigger: Shortcuts → Automation → When Alarm is Stopped → Open URL:'}
        </Text>
        <View style={styles.copyRow}>
          <Text style={styles.monoUrl} numberOfLines={1}>
            {WEB_APP_URL}
          </Text>
          <SpringButton style={UI.pill} onPress={() => copyText('web', WEB_APP_URL)}>
            {copiedKey === 'web' ? (
              <Check size={13} color={COLORS.mint} />
            ) : (
              <Copy size={13} color={COLORS.text} />
            )}
          </SpringButton>
        </View>

        <Text style={[styles.note, { marginTop: 10 }]}>
          {lang === 'sr'
            ? '2. Blokada aplikacija: When App Opened (Instagram/TikTok) → Get Contents of URL → Ako vrati "LOCKED" → Go to Home Screen:'
            : '2. App Blocker: When App Opened (Instagram/TikTok) → Get Contents of URL → If result is "LOCKED" → Go to Home Screen:'}
        </Text>
        <View style={styles.copyRow}>
          <Text style={styles.monoUrl} numberOfLines={1}>
            {shortcutStatusUrl}
          </Text>
          <SpringButton style={UI.pill} onPress={() => copyText('status', shortcutStatusUrl)}>
            {copiedKey === 'status' ? (
              <Check size={13} color={COLORS.mint} />
            ) : (
              <Copy size={13} color={COLORS.text} />
            )}
          </SpringButton>
        </View>
      </FadeSlideView>

      <FadeSlideView delay={170} style={UI.card}>
        <View style={styles.row}>
          <Shield size={18} color={COLORS.mint} />
          <Text style={styles.cardTitle}>{t.settings.permissionsTitle}</Text>
        </View>
        <Text style={styles.note}>{t.settings.iosNote}</Text>
        <Text style={styles.note}>{t.settings.androidNote}</Text>
        {perms && (
          <View style={{ gap: 8, marginTop: 10 }}>
            {(
              [
                ['camera', 'Camera (AI Pose & Photo)', perms.camera],
                ['microphone', 'Microphone (Audio Challenges)', perms.microphone],
                ['notifications', 'Alarms & Notifications', perms.notifications],
                ['usage_stats', 'Android UsageStats Blocker', perms.usageStats],
                ['overlay', 'Android Lock Overlay', perms.overlay],
              ] as const
            ).map(([k, lbl, ok]) => (
              <View key={k} style={styles.permRow}>
                <Text style={{ color: COLORS.text, fontSize: 13, flex: 1 }}>{lbl}</Text>
                <SpringButton
                  style={[UI.pill, ok && { borderColor: COLORS.mint }]}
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
  container: { padding: 18, gap: 14, paddingBottom: 40 },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800', flex: 1 },
  note: { color: COLORS.textMuted, fontSize: 12, marginTop: 6, lineHeight: 17 },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    backgroundColor: 'rgba(7,9,17,0.7)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  monoUrl: {
    flex: 1,
    color: COLORS.cyan,
    fontSize: 11,
    fontWeight: '700',
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});
