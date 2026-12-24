import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Brain, Camera, Image as ImageIcon, Minus, Plus, Radio, Trash2 } from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import { MissionDisplayCategory, splitMissionDisplay } from '../lib/missionLabels';
import { MissionConfig, MissionStep, newUuid } from '../lib/types';
import { SpringButton } from './Motion';

type MissionCategory = MissionDisplayCategory;

const CATEGORIZED_TEMPLATES: {
  category: MissionCategory;
  make: () => MissionConfig;
}[] = [
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'pushups', target: 10 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'chair_dips', target: 10 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'plank_seconds', target: 30 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'squats', target: 15 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'situps', target: 15 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'jumping_jacks', target: 20 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'high_knees', target: 24 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'lunges', target: 14 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'burpees', target: 10 }) },
  { category: 'ai', make: () => ({ type: 'pose_exercise', exercise: 'wall_sit_seconds', target: 30 }) },

  {
    category: 'photo',
    make: () => ({ type: 'photo_proof', preset: 'made_bed', verification: 'ai_with_peer_fallback' }),
  },
  {
    category: 'photo',
    make: () => ({
      type: 'photo_proof',
      preset: 'brush_teeth',
      verification: 'ai_with_peer_fallback',
    }),
  },
  {
    category: 'photo',
    make: () => ({
      type: 'photo_proof',
      preset: 'glass_of_water',
      verification: 'ai_with_peer_fallback',
    }),
  },
  {
    category: 'photo',
    make: () => ({ type: 'photo_proof', preset: 'outside_sky', verification: 'peer_only' }),
  },
  {
    category: 'photo',
    make: () => ({
      type: 'photo_proof',
      preset: 'custom',
      custom_prompt: 'Hold a spoon in the kitchen',
      verification: 'peer_only',
    }),
  },

  { category: 'sensor', make: () => ({ type: 'audio_challenge', mode: 'hairdryer_noise', duration_secs: 5 }) },
  { category: 'sensor', make: () => ({ type: 'audio_challenge', mode: 'clap_count', duration_secs: 10, target_count: 8 }) },
  { category: 'sensor', make: () => ({ type: 'light_sensor', min_lux: 250, duration_secs: 10 }) },
  { category: 'sensor', make: () => ({ type: 'barcode_scan', label: 'Toothpaste / Coffee' }) },
  { category: 'sensor', make: () => ({ type: 'shake_phone', target_shakes: 25, intensity: 'medium' }) },
  { category: 'sensor', make: () => ({ type: 'step_walk', target_steps: 50 }) },
  { category: 'sensor', make: () => ({ type: 'gps_move', min_meters: 40 }) },

  { category: 'brain', make: () => ({ type: 'math_sprint', count: 3, difficulty: 'medium' }) },
  { category: 'brain', make: () => ({ type: 'memory_grid', rounds: 2, grid_size: 3 }) },
  { category: 'brain', make: () => ({ type: 'typing_race', phrase_pack: 'savage_roast' }) },
  { category: 'brain', make: () => ({ type: 'stroop_reflex', target_correct: 5 }) },
];

function getStepperMeta(cfg: MissionConfig): { valueLabel: string; adjust: (dir: -1 | 1) => MissionConfig } | null {
  switch (cfg.type) {
    case 'pose_exercise': {
      const isTimed = cfg.exercise === 'plank_seconds' || cfg.exercise === 'wall_sit_seconds';
      const step = isTimed ? 10 : 5;
      const min = isTimed ? 10 : 5;
      const max = 200;
      return {
        valueLabel: isTimed ? `${cfg.target}s` : `${cfg.target}`,
        adjust: (dir) => ({
          ...cfg,
          target: Math.max(min, Math.min(max, cfg.target + dir * step)),
        }),
      };
    }
    case 'audio_challenge':
      if (cfg.mode === 'clap_count') {
        const cur = cfg.target_count ?? 8;
        return {
          valueLabel: `${cur}`,
          adjust: (dir) => ({
            ...cfg,
            target_count: Math.max(2, Math.min(30, cur + dir * 2)),
          }),
        };
      }
      return {
        valueLabel: `${cfg.duration_secs}s`,
        adjust: (dir) => ({
          ...cfg,
          duration_secs: Math.max(3, Math.min(30, cfg.duration_secs + dir * 2)),
        }),
      };
    case 'light_sensor':
      return {
        valueLabel: `${cfg.duration_secs}s`,
        adjust: (dir) => ({
          ...cfg,
          duration_secs: Math.max(5, Math.min(45, cfg.duration_secs + dir * 5)),
        }),
      };
    case 'shake_phone':
      return {
        valueLabel: `${cfg.target_shakes}`,
        adjust: (dir) => ({
          ...cfg,
          target_shakes: Math.max(10, Math.min(100, cfg.target_shakes + dir * 5)),
        }),
      };
    case 'step_walk':
      return {
        valueLabel: `${cfg.target_steps}`,
        adjust: (dir) => ({
          ...cfg,
          target_steps: Math.max(20, Math.min(300, cfg.target_steps + dir * 10)),
        }),
      };
    case 'gps_move':
      return {
        valueLabel: `${cfg.min_meters}m`,
        adjust: (dir) => ({
          ...cfg,
          min_meters: Math.max(20, Math.min(300, cfg.min_meters + dir * 10)),
        }),
      };
    case 'math_sprint':
      return {
        valueLabel: `${cfg.count}`,
        adjust: (dir) => ({
          ...cfg,
          count: Math.max(1, Math.min(12, cfg.count + dir)),
        }),
      };
    case 'memory_grid':
      return {
        valueLabel: `${cfg.rounds}`,
        adjust: (dir) => ({
          ...cfg,
          rounds: Math.max(1, Math.min(6, cfg.rounds + dir)),
        }),
      };
    case 'stroop_reflex':
      return {
        valueLabel: `${cfg.target_correct}`,
        adjust: (dir) => ({
          ...cfg,
          target_correct: Math.max(3, Math.min(20, cfg.target_correct + dir * 2)),
        }),
      };
    default:
      return null;
  }
}

function renderCategoryIcon(cat: MissionCategory, size = 11) {
  switch (cat) {
    case 'ai':
      return <Camera size={size} color={COLORS.primary} />;
    case 'photo':
      return <ImageIcon size={size} color={COLORS.mint} />;
    case 'sensor':
      return <Radio size={size} color={COLORS.amber} />;
    case 'brain':
      return <Brain size={size} color={COLORS.violet} />;
  }
}

interface Props {
  missions: MissionStep[];
  onChange: (next: MissionStep[]) => void;
  title: string;
  subtitle?: string;
  spotlightBadge?: string;
  minCount?: number;
}

export function MissionEditorList({
  missions,
  onChange,
  title,
  subtitle,
  spotlightBadge,
  minCount = 1,
}: Props) {
  const { t, lang } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [category, setCategory] = useState<MissionCategory>('ai');

  const categoryLabels: { key: MissionCategory; label: string }[] = [
    { key: 'ai', label: lang === 'sr' ? 'AI Vežbe' : 'AI Camera' },
    { key: 'photo', label: lang === 'sr' ? 'Foto' : 'Photo' },
    { key: 'sensor', label: lang === 'sr' ? 'Senzori' : 'Sensors' },
    { key: 'brain', label: lang === 'sr' ? 'Mozak' : 'Brain' },
  ];

  const addMission = (cfg: MissionConfig) => {
    onChange([...missions, { id: newUuid(), config: cfg }]);
    setPickerOpen(false);
  };

  const updateMissionAt = (idx: number, nextCfg: MissionConfig) => {
    onChange(missions.map((m, i) => (i === idx ? { ...m, config: nextCfg } : m)));
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.headerBlock}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, gap: 4 }}>
            {spotlightBadge && (
              <View style={styles.spotlightPill}>
                <Text style={styles.spotlightPillText}>{spotlightBadge}</Text>
              </View>
            )}
            <Text style={styles.sectionTitle}>{title}</Text>
          </View>
          <SpringButton
            style={[UI.pill, pickerOpen ? styles.addPillActive : styles.addPill]}
            onPress={() => setPickerOpen((v) => !v)}
          >
            <Text style={[styles.addPillText, pickerOpen && { color: '#FFFFFF' }]}>
              {pickerOpen ? (lang === 'sr' ? 'Zatvori' : 'Close') : t.builder.addMission}
            </Text>
          </SpringButton>
        </View>
        {subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}
      </View>

      {pickerOpen && (
        <View style={[UI.card, styles.pickerBox]}>
          <View style={styles.catRow}>
            {categoryLabels.map((cat) => (
              <SpringButton
                key={cat.key}
                style={[styles.catPill, category === cat.key && styles.catPillActive]}
                onPress={() => setCategory(cat.key)}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.catText, category === cat.key && { color: '#FFFFFF' }]}
                >
                  {cat.label}
                </Text>
              </SpringButton>
            ))}
          </View>

          <View style={{ gap: 6 }}>
            {CATEGORIZED_TEMPLATES.filter((tpl) => tpl.category === category).map((tpl, idx) => {
              const cfg = tpl.make();
              const parts = splitMissionDisplay(cfg, t, lang);
              return (
                <SpringButton
                  key={`${category}-${idx}`}
                  style={styles.tplRow}
                  onPress={() => addMission(cfg)}
                >
                  <Plus size={14} color={COLORS.mint} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tplText} numberOfLines={1}>
                      {parts.title}
                    </Text>
                  </View>
                  <View style={styles.tplTag}>
                    {renderCategoryIcon(parts.category, 10)}
                    <Text style={styles.tplTagText}>{parts.badge}</Text>
                  </View>
                </SpringButton>
              );
            })}
          </View>
        </View>
      )}

      <View style={{ gap: 8 }}>
        {missions.map((m, idx) => {
          const stepper = getStepperMeta(m.config);
          const parts = splitMissionDisplay(m.config, t, lang);
          return (
            <View key={m.id} style={styles.missionCard}>
              <View style={styles.indexBadge}>
                <Text style={styles.indexText}>{idx + 1}</Text>
              </View>

              <View style={styles.missionTextCol}>
                <Text style={styles.missionName} numberOfLines={1}>
                  {parts.title}
                </Text>
                <View style={styles.missionBadgeRow}>
                  {renderCategoryIcon(parts.category, 11)}
                  <Text style={styles.missionBadgeText} numberOfLines={1}>
                    {parts.badge}
                  </Text>
                </View>
              </View>

              {stepper && (
                <View style={styles.stepperGroup}>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() => updateMissionAt(idx, stepper.adjust(-1))}
                  >
                    <Minus size={12} color={COLORS.text} />
                  </SpringButton>
                  <Text style={styles.stepValue}>{stepper.valueLabel}</Text>
                  <SpringButton
                    style={styles.stepBtn}
                    onPress={() => updateMissionAt(idx, stepper.adjust(1))}
                  >
                    <Plus size={12} color={COLORS.text} />
                  </SpringButton>
                </View>
              )}

              {missions.length > minCount && (
                <SpringButton
                  style={styles.trashBtn}
                  onPress={() => onChange(missions.filter((x) => x.id !== m.id))}
                >
                  <Trash2 size={15} color={COLORS.crimson} />
                </SpringButton>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerBlock: { gap: 4 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  spotlightPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  spotlightPillText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  sectionSubtitle: { color: COLORS.textMuted, fontSize: 12, lineHeight: 16 },
  addPill: {
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.primarySoft,
  },
  addPillActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  addPillText: { color: COLORS.primary, fontSize: 12, fontWeight: '800' },
  pickerBox: { padding: 12, gap: 10, borderRadius: 18 },
  catRow: { flexDirection: 'row', gap: 6 },
  catPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  catPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  catText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800' },
  tplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tplText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  tplTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tplTagText: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  missionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  indexBadge: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: { color: COLORS.primary, fontSize: 11, fontWeight: '900' },
  missionTextCol: { flex: 1, gap: 3, minWidth: 0 },
  missionName: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  missionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  missionBadgeText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    padding: 3,
  },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '900',
    minWidth: 28,
    textAlign: 'center',
  },
  trashBtn: { padding: 4 },
});
