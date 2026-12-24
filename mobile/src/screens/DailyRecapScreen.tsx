import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Activity,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react-native';
import { COLORS, UI } from '../theme';
import { useI18n } from '../i18n';
import {
  computeDailyQuests,
  computeDayGrade,
  computeDayMissionsCompleted,
  computeDayReps,
  computeUnlockedBadges,
  computeXpAndRank,
  createEmptyRecord,
  DayGrade,
  formatLocalDateKey,
  getLast7Days,
  RecapState,
} from '../lib/recapStore';
import { AnimatedProgressBar, FadeSlideView, SpringButton } from '../components/Motion';

interface Props {
  recap: RecapState;
  streak: number;
  displayName: string;
  onBack?: () => void;
}

function gradeColor(g: DayGrade): string {
  switch (g) {
    case 'S':
      return COLORS.mint;
    case 'A':
      return COLORS.primary;
    case 'B':
      return COLORS.amber;
    case 'C':
      return COLORS.textMuted;
    case 'F':
      return COLORS.crimson;
  }
}

export function DailyRecapScreen({ recap, streak, displayName, onBack }: Props) {
  const { t } = useI18n();
  const now = new Date();
  const todayKey = formatLocalDateKey(now);
  const today = recap.days[todayKey] ?? createEmptyRecord();
  const todayReps = computeDayReps(today);
  const todayDone = computeDayMissionsCompleted(today);
  const todayFailed = today.friend_failed + today.duels_lost;
  const grade = computeDayGrade(today);
  const gColor = gradeColor(grade);

  const last7 = getLast7Days(recap, now);
  const maxWeekReps = Math.max(20, ...last7.map((d) => d.reps));
  const badges = computeUnlockedBadges(recap, streak);
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const quests = computeDailyQuests(today);
  const questsDone = quests.filter((q) => q.done).length;
  const xpRank = computeXpAndRank(recap);
  const rankName =
    xpRank.rankId === 'diamond'
      ? t.recap.rankDiamond
      : xpRank.rankId === 'platinum'
        ? t.recap.rankPlatinum
        : xpRank.rankId === 'gold'
          ? t.recap.rankGold
          : xpRank.rankId === 'silver'
            ? t.recap.rankSilver
            : t.recap.rankBronze;
  const questTitleMap: Record<string, string> = {
    early_riser: t.recap.questEarlyTitle,
    rep_crusher: t.recap.questRepsTitle,
    challenge_grinder: t.recap.questChallengeTitle,
  };

  const badgeTitleMap: Record<string, { title: string; desc: string }> = {
    first_blood: { title: t.recap.badgeFirstTitle, desc: t.recap.badgeFirstDesc },
    pushup_club_1000: { title: t.recap.badge1kTitle, desc: t.recap.badge1kDesc },
    early_bird: { title: t.recap.badgeEarlyTitle, desc: t.recap.badgeEarlyDesc },
    iron_streak: { title: t.recap.badgeStreakTitle, desc: t.recap.badgeStreakDesc },
    speed_demon: { title: t.recap.badgeSpeedTitle, desc: t.recap.badgeSpeedDesc },
    comeback_king: { title: t.recap.badgeComebackTitle, desc: t.recap.badgeComebackDesc },
    duel_champion: { title: t.recap.badgeDuelTitle, desc: t.recap.badgeDuelDesc },
    unbroken: { title: t.recap.badgeFriendTitle, desc: t.recap.badgeFriendDesc },
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {onBack && (
        <SpringButton style={[UI.pill, { alignSelf: 'flex-start' }]} onPress={onBack}>
          <Text style={{ color: COLORS.mint, fontSize: 12, fontWeight: '800' }}>
            ← {t.race.backHome}
          </Text>
        </SpringButton>
      )}

      <FadeSlideView style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t.recap.title}</Text>
          <Text style={styles.subtitle}>
            {displayName} · {todayKey}
          </Text>
        </View>
        <View style={styles.streakChip}>
          <Flame size={14} color={COLORS.amber} />
          <Text style={styles.streakChipText}>{streak}d</Text>
        </View>
      </FadeSlideView>

      {/* Hero Day Grade Card */}
      <FadeSlideView
        delay={40}
        style={[
          UI.cardElevated,
          { borderColor: `${gColor}66`, gap: 14 },
        ]}
      >
        <View style={styles.heroTop}>
          <View
            style={[
              styles.gradeBadge,
              {
                borderColor: gColor,
                backgroundColor: `${gColor}1F`,
              },
            ]}
          >
            <Text style={[styles.gradeLetter, { color: gColor }]}>{grade}</Text>
            <Text style={[styles.gradeCaption, { color: gColor }]}>{t.recap.dayGrade}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.heroTitle}>{t.recap.todaySummary}</Text>
            <Text style={styles.heroDesc}>
              {grade === 'S'
                ? t.recap.gradeDescS
                : grade === 'A'
                  ? t.recap.gradeDescA
                  : grade === 'B'
                    ? t.recap.gradeDescB
                    : grade === 'F'
                      ? t.recap.gradeDescF
                      : t.recap.gradeDescC}
            </Text>
          </View>
        </View>

        <View style={styles.heroMetricsRow}>
          <View style={styles.heroMetricBox}>
            <Zap size={15} color={COLORS.mint} />
            <Text style={styles.heroMetricVal}>{todayReps}</Text>
            <Text style={styles.heroMetricLbl}>{t.recap.todayReps}</Text>
          </View>
          <View style={styles.heroMetricBox}>
            <CheckCircle2 size={15} color={COLORS.primary} />
            <Text style={styles.heroMetricVal}>{todayDone}</Text>
            <Text style={styles.heroMetricLbl}>{t.recap.missionsDone}</Text>
          </View>
          <View style={styles.heroMetricBox}>
            <ShieldAlert size={15} color={COLORS.crimson} />
            <Text style={[styles.heroMetricVal, todayFailed > 0 && { color: COLORS.crimson }]}>
              {todayFailed}
            </Text>
            <Text style={styles.heroMetricLbl}>{t.recap.failedLabel}</Text>
          </View>
        </View>
      </FadeSlideView>

      {/* XP & Rank Tier Card */}
      <FadeSlideView delay={52} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <Zap size={16} color={COLORS.primary} />
          <Text style={styles.sectionTitle}>{t.recap.xpRankTitle}</Text>
          <View style={styles.rankChip}>
            <Text style={styles.rankChipTxt}>
              {rankName} · {t.recap.levelLabel} {xpRank.level}
            </Text>
          </View>
        </View>
        <AnimatedProgressBar
          pct={Math.max(4, xpRank.levelProgressPct)}
          color={COLORS.primary}
          trackColor={COLORS.surface}
          height={6}
          style={{ marginTop: 3 }}
        />
        <Text style={[styles.badgeDesc, { marginTop: 6 }]}>
          {xpRank.xp} XP · {xpRank.xpToNext} {t.recap.xpToNextLabel}
        </Text>
      </FadeSlideView>

      {/* Today's Daily Quests */}
      <FadeSlideView delay={60} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <CheckCircle2 size={16} color={COLORS.mint} />
          <Text style={styles.sectionTitle}>{t.recap.questsTitle}</Text>
          <Text style={styles.sectionMeta}>
            {questsDone}/{quests.length}
          </Text>
        </View>
        <View style={{ gap: 8 }}>
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));
            return (
              <View
                key={q.id}
                style={[
                  styles.questRow,
                  q.done && {
                    borderColor: 'rgba(46,229,181,0.45)',
                    backgroundColor: 'rgba(46,229,181,0.08)',
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.badgeName, { flex: 1 }, q.done && { color: COLORS.mint }]}>
                    {questTitleMap[q.id]}
                  </Text>
                  <Text style={[styles.xpPill, q.done && { color: COLORS.mint }]}>
                    +{q.xpReward} XP · {q.current}/{q.target}
                  </Text>
                </View>
                <AnimatedProgressBar
                  pct={pct}
                  color={q.done ? COLORS.mint : COLORS.amber}
                  trackColor={COLORS.surface}
                  height={5}
                  style={{ marginTop: 2 }}
                />
              </View>
            );
          })}
        </View>
      </FadeSlideView>

      {/* Exercise Breakdown */}
      <FadeSlideView delay={70} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <Activity size={16} color={COLORS.mint} />
          <Text style={styles.sectionTitle}>{t.recap.exerciseBreakdown}</Text>
          <Text style={styles.sectionMeta}>{t.recap.todayVsAll}</Text>
        </View>
        <View style={styles.exGrid}>
          {[
            [t.recap.pushups, today.pushups, recap.totals.pushups, COLORS.mint],
            [t.recap.chairDips, today.chair_dips, recap.totals.chair_dips, COLORS.primary],
            [t.recap.squats, today.squats, recap.totals.squats, COLORS.amber],
            [t.recap.situps, today.situps, recap.totals.situps, COLORS.violet],
            [t.recap.jumpingJacks, today.jumping_jacks, recap.totals.jumping_jacks, COLORS.mint],
            [t.recap.plankSecs, today.plank_seconds, recap.totals.plank_seconds, COLORS.primary],
            [t.recap.highKnees, today.high_knees ?? 0, recap.totals.high_knees ?? 0, COLORS.amber],
            [t.recap.lunges, today.lunges ?? 0, recap.totals.lunges ?? 0, COLORS.violet],
            [t.recap.burpees, today.burpees ?? 0, recap.totals.burpees ?? 0, COLORS.crimson],
            [t.recap.wallSitSecs, today.wall_sit_seconds ?? 0, recap.totals.wall_sit_seconds ?? 0, COLORS.mint],
          ].map(([label, tVal, aVal, col]) => (
            <View key={String(label)} style={styles.exCell}>
              <Text style={styles.exLabel} numberOfLines={1}>
                {label}
              </Text>
              <Text style={[styles.exToday, { color: String(col) }]}>{tVal}</Text>
              <Text style={styles.exTotal}>
                {t.recap.allTimeShort}: {aVal}
              </Text>
            </View>
          ))}
        </View>
      </FadeSlideView>

      {/* 7-Day History Chart */}
      <FadeSlideView delay={100} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <Sparkles size={16} color={COLORS.violet} />
          <Text style={styles.sectionTitle}>{t.recap.last7Days}</Text>
        </View>
        <View style={styles.chartRow}>
          {last7.map((d) => {
            const pct = Math.max(8, Math.round((d.reps / maxWeekReps) * 100));
            const barCol = gradeColor(d.grade);
            const isToday = d.dateKey === todayKey;
            return (
              <View key={d.dateKey} style={styles.chartCol}>
                <Text style={styles.chartVal}>{d.reps > 0 ? d.reps : ''}</Text>
                <View style={styles.chartTrack}>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: `${pct}%`,
                        backgroundColor: d.reps > 0 ? barCol : COLORS.surface,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.chartGrade,
                    { color: d.reps > 0 ? barCol : COLORS.textDim },
                  ]}
                >
                  {d.grade}
                </Text>
                <Text style={[styles.chartDay, isToday && { color: COLORS.mint }]}>{d.label}</Text>
              </View>
            );
          })}
        </View>
      </FadeSlideView>

      {/* Personal Records */}
      <FadeSlideView delay={130} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <Trophy size={16} color={COLORS.amber} />
          <Text style={styles.sectionTitle}>{t.recap.personalRecords}</Text>
        </View>
        <View style={styles.prGrid}>
          <View style={styles.prCell}>
            <Zap size={14} color={COLORS.mint} />
            <Text style={styles.prValue}>{recap.prs.best_day_total_reps}</Text>
            <Text style={styles.prLabel}>{t.recap.prBestDay}</Text>
          </View>
          <View style={styles.prCell}>
            <Flame size={14} color={COLORS.amber} />
            <Text style={styles.prValue}>{recap.prs.best_day_pushups}</Text>
            <Text style={styles.prLabel}>{t.recap.prPushups}</Text>
          </View>
          <View style={styles.prCell}>
            <Clock size={14} color={COLORS.primary} />
            <Text style={styles.prValue}>
              {recap.prs.fastest_challenge_secs !== null
                ? `${recap.prs.fastest_challenge_secs}s`
                : '—'}
            </Text>
            <Text style={styles.prLabel}>{t.recap.prFastest}</Text>
          </View>
          <View style={styles.prCell}>
            <Swords size={14} color={COLORS.violet} />
            <Text style={styles.prValue}>
              {recap.totals.duels_won}W · {recap.totals.alarms_completed}⏰
            </Text>
            <Text style={styles.prLabel}>{t.recap.prDuelsAlarms}</Text>
          </View>
        </View>
      </FadeSlideView>

      {/* Achievement Badges */}
      <FadeSlideView delay={160} style={UI.cardElevated}>
        <View style={styles.sectionTitleRow}>
          <Award size={16} color={COLORS.mint} />
          <Text style={styles.sectionTitle}>{t.recap.badgesTitle}</Text>
          <Text style={styles.sectionMeta}>
            {unlockedCount}/{badges.length}
          </Text>
        </View>
        <View style={{ gap: 10, marginTop: 6 }}>
          {badges.map((b) => {
            const meta = badgeTitleMap[b.id];
            const pct = Math.min(100, Math.round((b.current / b.target) * 100));
            return (
              <View
                key={b.id}
                style={[
                  styles.badgeRow,
                  b.unlocked && {
                    borderColor: 'rgba(46, 229, 181, 0.45)',
                    backgroundColor: 'rgba(46, 229, 181, 0.08)',
                  },
                ]}
              >
                <View
                  style={[
                    styles.badgeIcon,
                    b.unlocked && { backgroundColor: COLORS.mint, borderColor: COLORS.mint },
                  ]}
                >
                  <Award size={16} color={b.unlocked ? '#FFFFFF' : COLORS.textDim} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[styles.badgeName, b.unlocked && { color: COLORS.mint }]}>
                      {meta?.title ?? b.id}
                    </Text>
                    <Text style={styles.badgeProgText}>
                      {b.current}/{b.target}
                    </Text>
                  </View>
                  <Text style={styles.badgeDesc}>{meta?.desc ?? ''}</Text>
                  <AnimatedProgressBar
                    pct={pct}
                    color={b.unlocked ? COLORS.mint : COLORS.primary}
                    trackColor={COLORS.surface}
                    height={5}
                    style={{ marginTop: 3 }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </FadeSlideView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, paddingBottom: 42 },
  headerRow: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', gap: 10 },
  title: { color: COLORS.text, fontSize: 24, fontWeight: '900' },
  subtitle: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  streakChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 5,
    backgroundColor: COLORS.amberSoft,
    borderColor: 'rgba(255, 181, 71, 0.45)',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  streakChipText: { color: COLORS.amber, fontWeight: '900', fontSize: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  gradeBadge: {
    width: 72,
    height: 76,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeLetter: { fontSize: 34, fontWeight: '900', lineHeight: 38 },
  gradeCaption: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  heroTitle: { color: COLORS.text, fontSize: 17, fontWeight: '900' },
  heroDesc: { color: COLORS.textMuted, fontSize: 12, lineHeight: 17 },
  heroMetricsRow: { flexDirection: 'row', gap: 8 },
  heroMetricBox: {
    flex: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 3,
  },
  heroMetricVal: { color: COLORS.text, fontSize: 18, fontWeight: '900' },
  heroMetricLbl: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800', flex: 1 },
  sectionMeta: { color: COLORS.textDim, fontSize: 11, fontWeight: '700' },
  exGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  exCell: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    gap: 2,
  },
  exLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  exToday: { fontSize: 20, fontWeight: '900' },
  exTotal: { color: COLORS.textDim, fontSize: 10, fontWeight: '700' },
  chartRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-end', height: 148, paddingTop: 10 },
  chartCol: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  chartVal: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', height: 14 },
  chartTrack: {
    flex: 1,
    width: '72%',
    backgroundColor: COLORS.glass,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  chartBar: { width: '100%', borderRadius: 8 },
  chartGrade: { fontSize: 10, fontWeight: '900' },
  chartDay: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  prGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prCell: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  prValue: { color: COLORS.text, fontSize: 18, fontWeight: '900' },
  prLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
  },
  badgeIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeName: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  badgeDesc: { color: COLORS.textMuted, fontSize: 11 },
  badgeProgText: { color: COLORS.textDim, fontSize: 11, fontWeight: '800' },
  progTrack: {
    height: 5,
    borderRadius: 99,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
    marginTop: 3,
  },
  progFill: { height: '100%', borderRadius: 99 },
  rankChip: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  rankChipTxt: { color: COLORS.violet, fontSize: 11, fontWeight: '900' },
  questRow: {
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 13,
    padding: 10,
    gap: 6,
  },
  xpPill: { color: COLORS.amber, fontSize: 11, fontWeight: '900' },
});
