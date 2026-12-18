import React, { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AlarmClock, Flame, Globe } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { UserProfile } from '../lib/types';
import { FadeSlideView, SlidingTabBar, SpringButton } from '../components/Motion';

interface Props {
  api: ApiClient;
  onAuthenticated: (token: string, user: UserProfile, joinedRoomId?: string) => void;
  onEnterSoloMode: (displayName: string) => void;
}

export function AuthScreen({ api, onAuthenticated, onEnterSoloMode }: Props) {
  const { t, lang, setLang } = useI18n();
  const [showAccountTabs, setShowAccountTabs] = useState(false);
  const [tab, setTab] = useState<'guest' | 'login' | 'register'>('guest');
  const [displayName, setDisplayName] = useState('');
  const [partyCode, setPartyCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    setLoading(true);
    try {
      const authRes =
        tab === 'guest'
          ? await api.guestLogin(displayName.trim() || 'MorningRacer')
          : tab === 'login'
            ? await api.login(username, password)
            : await api.register(username, displayName || username, password);

      let joinedRoomId: string | undefined;
      const cleanCode = partyCode.trim().toUpperCase();
      if (cleanCode.length > 0) {
        const authedApi = new ApiClient(api.baseUrl, authRes.token);
        const room = await authedApi.joinRoom(cleanCode);
        joinedRoomId = room.id;
      }

      onAuthenticated(authRes.token, authRes.user, joinedRoomId);
    } catch (e: any) {
      setErr(e?.message || 'Connection failed — please try again in a few seconds');
    } finally {
      setLoading(false);
    }
  };

  const hasPartyCode = partyCode.trim().length > 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideView style={styles.topRow}>
        <View style={styles.brandBadge}>
          <Image
            source={require('../../assets/icon.png')}
            style={{ width: 22, height: 22, borderRadius: 6 }}
          />
          <Text style={styles.brandText}>{t.app.name}</Text>
        </View>
        <SpringButton style={UI.pill} onPress={() => setLang(lang === 'en' ? 'sr' : 'en')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Globe size={13} color={COLORS.primary} />
            <Text style={{ color: COLORS.text, fontSize: 12, fontWeight: '700' }}>
              {lang === 'en' ? 'EN / SR' : 'SR / EN'}
            </Text>
          </View>
        </SpringButton>
      </FadeSlideView>

      <FadeSlideView delay={50} style={styles.hero}>
        <View style={styles.heroArtWrap}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.heroArt}
            resizeMode="cover"
          />
        </View>
        <Text style={styles.heroTitle}>{t.app.tagline}</Text>
        <Text style={styles.heroSub}>{t.auth.subtitle}</Text>
      </FadeSlideView>

      <FadeSlideView delay={120} style={UI.cardElevated}>
        {showAccountTabs && (
          <View style={{ marginBottom: 14 }}>
            <SlidingTabBar
              variant="segment"
              activeKey={tab}
              onSelect={setTab}
              items={[
                { key: 'guest', label: t.auth.quickTab },
                { key: 'login', label: t.auth.signInTab },
                { key: 'register', label: t.auth.registerTab },
              ]}
            />
          </View>
        )}

        <View style={{ gap: 12 }}>
          {tab !== 'login' && (
            <View>
              <Text style={styles.label}>{t.auth.displayName}</Text>
              <TextInput
                style={UI.input}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="e.g. Marko"
                placeholderTextColor={COLORS.textDim}
              />
            </View>
          )}

          {tab === 'guest' && (
            <View>
              <Text style={styles.label}>{t.auth.optionalPartyCode}</Text>
              <TextInput
                style={UI.input}
                value={partyCode}
                onChangeText={(txt) => setPartyCode(txt.toUpperCase())}
                autoCapitalize="characters"
                maxLength={6}
                placeholder="e.g. X7K29P"
                placeholderTextColor={COLORS.textDim}
              />
            </View>
          )}

          {tab !== 'guest' && (
            <>
              <View>
                <Text style={styles.label}>{t.auth.username}</Text>
                <TextInput
                  style={UI.input}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  placeholder="username"
                  placeholderTextColor={COLORS.textDim}
                />
              </View>
              <View>
                <Text style={styles.label}>{t.auth.password}</Text>
                <TextInput
                  style={UI.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="••••••"
                  placeholderTextColor={COLORS.textDim}
                />
              </View>
            </>
          )}

          {err && <Text style={styles.errText}>{err}</Text>}

          <SpringButton style={UI.primaryBtn} onPress={submit} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Flame size={17} color="#FFFFFF" />
                <Text style={UI.primaryBtnText}>
                  {tab === 'guest'
                    ? hasPartyCode
                      ? t.auth.joinPartyBtn
                      : t.auth.quickJoinBtn
                    : tab === 'login'
                      ? t.auth.signInBtn
                      : t.auth.registerBtn}
                </Text>
              </>
            )}
          </SpringButton>

          <SpringButton
            style={UI.mintBtn}
            onPress={() => onEnterSoloMode(displayName.trim() || 'Solo Racer')}
          >
            <AlarmClock size={17} color="#FFFFFF" />
            <Text style={UI.mintBtnText}>{t.solo.enterSoloBtn}</Text>
          </SpringButton>

          <SpringButton
            style={styles.toggleLink}
            onPress={() => {
              if (showAccountTabs) {
                setShowAccountTabs(false);
                setTab('guest');
              } else {
                setShowAccountTabs(true);
                setTab('login');
              }
            }}
          >
            <Text style={styles.toggleText}>
              {showAccountTabs ? t.auth.backToGuest : t.auth.accountToggle}
            </Text>
          </SpringButton>
        </View>
      </FadeSlideView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, justifyContent: 'center', gap: 22 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  brandText: { color: COLORS.text, fontWeight: '800', fontSize: 14 },
  hero: { gap: 8, alignItems: 'center' },
  heroArtWrap: {
    width: 86,
    height: 86,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: COLORS.primary,
    marginBottom: 6,
    shadowColor: '#F05A37',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 6,
  },
  heroArt: { width: '100%', height: '100%' },
  heroTitle: {
    color: COLORS.text,
    fontSize: 30,
    fontWeight: '900',
    lineHeight: 36,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  heroSub: { color: COLORS.textMuted, fontSize: 13.5, lineHeight: 20, textAlign: 'center', maxWidth: 320 },
  label: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  errText: { color: COLORS.crimson, fontSize: 13, textAlign: 'center' },
  toggleLink: { paddingVertical: 6, alignItems: 'center' },
  toggleText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
});
