import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Lock, ShieldAlert, Unlock, X } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { ApiClient } from '../lib/api';
import { formatPunishmentSummary } from '../lib/missionLabels';
import { stopAppBlock } from '../lib/nativeBlocker';
import { ActivePunishment, MissionConfig } from '../lib/types';
import { MissionDispatcher } from '../components/missions/MissionDispatcher';
import { FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  api: ApiClient;
  punishments: ActivePunishment[];
  onRefresh: () => void;
}

export function PunishmentsScreen({ api, punishments, onRefresh }: Props) {
  const { t } = useI18n();
  const [previewLock, setPreviewLock] = useState<ActivePunishment | null>(null);
  const [redeemTarget, setRedeemTarget] = useState<{
    punishment: ActivePunishment;
    mission: MissionConfig;
  } | null>(null);

  const startRedemption = (p: ActivePunishment) => {
    const mission: MissionConfig =
      p.config.type === 'app_block' && p.config.redemption
        ? p.config.redemption
        : { type: 'pose_exercise', exercise: 'pushups', target: 50 };
    setPreviewLock(null);
    setRedeemTarget({ punishment: p, mission });
  };

  const completeRedemption = async () => {
    if (!redeemTarget) return;
    await api.redeemPunishment(redeemTarget.punishment.id);
    await stopAppBlock(redeemTarget.punishment.id);
    setRedeemTarget(null);
    onRefresh();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <FadeSlideView>
        <Text style={styles.title}>{t.penalties.title}</Text>
      </FadeSlideView>

      {punishments.length === 0 ? (
        <FadeSlideView
          delay={60}
          style={[UI.cardElevated, { alignItems: 'center', gap: 10, paddingVertical: 32 }]}
        >
          <CheckCircle2 size={40} color={COLORS.mint} />
          <Text style={{ color: COLORS.text, fontSize: 18, fontWeight: '900' }}>
            {t.penalties.noneTitle}
          </Text>
          <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center' }}>
            {t.penalties.noneSub}
          </Text>
        </FadeSlideView>
      ) : (
        punishments.map((p) => (
          <FadeSlideView
            key={p.id}
            style={[UI.cardElevated, { borderColor: 'rgba(255, 59, 107, 0.45)', gap: 12 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={20} color={COLORS.crimson} />
              <Text style={{ color: COLORS.crimson, fontWeight: '900', fontSize: 15, flex: 1 }}>
                {formatPunishmentSummary(p.config, t)}
              </Text>
            </View>

            {p.config.type === 'app_block' && (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {p.config.apps.map((app) => (
                    <View key={app.display_name} style={styles.appChip}>
                      <Lock size={12} color={COLORS.crimson} />
                      <Text style={{ color: COLORS.text, fontSize: 12, fontWeight: '700' }}>
                        {app.display_name}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <SpringButton
                    style={[UI.secondaryBtn, { flex: 1 }]}
                    onPress={() => setPreviewLock(p)}
                  >
                    <Text style={[UI.secondaryBtnText, { fontSize: 12 }]}>
                      {t.penalties.previewLock}
                    </Text>
                  </SpringButton>
                  <SpringButton
                    style={[UI.mintBtn, { flex: 1 }]}
                    onPress={() => startRedemption(p)}
                  >
                    <Unlock size={15} color="#041A13" />
                    <Text style={[UI.mintBtnText, { fontSize: 12 }]}>
                      {t.penalties.startRedemption}
                    </Text>
                  </SpringButton>
                </View>
              </>
            )}
          </FadeSlideView>
        ))
      )}

      <Modal visible={!!previewLock} animationType="fade">
        <View style={styles.lockOverlay}>
          <Lock size={54} color={COLORS.crimson} />
          <Text style={styles.lockTitle}>{t.penalties.lockOverlayTitle}</Text>
          <Text style={styles.lockDesc}>{t.penalties.lockOverlayDesc}</Text>
          {previewLock && (
            <SpringButton
              style={[UI.mintBtn, { width: '100%' }]}
              onPress={() => startRedemption(previewLock)}
            >
              <Unlock size={17} color="#041A13" />
              <Text style={UI.mintBtnText}>{t.penalties.startRedemption}</Text>
            </SpringButton>
          )}
          <SpringButton style={UI.secondaryBtn} onPress={() => setPreviewLock(null)}>
            <Text style={UI.secondaryBtnText}>{t.penalties.closePreview}</Text>
          </SpringButton>
        </View>
      </Modal>

      <Modal visible={!!redeemTarget} animationType="slide">
        <View style={styles.redeemScreen}>
          <View style={styles.redeemHeader}>
            <Text style={{ color: COLORS.text, fontSize: 18, fontWeight: '900' }}>
              {t.penalties.startRedemption}
            </Text>
            <SpringButton style={UI.pill} onPress={() => setRedeemTarget(null)}>
              <X size={18} color={COLORS.text} />
            </SpringButton>
          </View>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            {redeemTarget && (
              <MissionDispatcher
                api={api}
                raceId={redeemTarget.punishment.race_id}
                stepIndex={0}
                mission={redeemTarget.mission}
                isSimulation={true}
                onProgress={() => {}}
                onComplete={completeRedemption}
              />
            )}
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 40 },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  appChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.crimsonSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  lockOverlay: {
    flex: 1,
    backgroundColor: COLORS.bg,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  lockTitle: { color: COLORS.crimson, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  lockDesc: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  redeemScreen: { flex: 1, backgroundColor: COLORS.bg },
  redeemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
});
