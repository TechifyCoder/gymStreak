/**
 * Stats screen — powered by GET /api/v1/habits/gym/stats.
 *
 * Route: app/(app)/stats.tsx
 * Features:
 * - Persisted offline-ready cache via useStats() + CacheStatusBanner + pull-to-refresh
 * - Friendly unlock card when hasEnoughData is false (and nothing else)
 * - Consistency (30d) with thin progress bar + Total check-ins
 * - Current streak (ember) + Best streak (green, matching v1.2)
 * - This week pills + Last week summary
 * - Insight cards (Average check-in time, Best day), hidden when null
 * - Last 6 months bars drawn with plain Views (highest ratio in green)
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useIsRestoring } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { ChevronLeft, Clock, CalendarDays, BarChart3 } from "lucide-react-native";

import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import {
  LABELS,
  bestDayLine,
  buildingStatsLine,
  daysShowedUpLine,
  formatStudyDuration,
  lastWeekLine,
  thisWeekLine,
  usualTimeLine,
} from "../../src/copy/insights";
import { todayDateIST } from "../../src/hooks/useMonthHistory";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { useStats } from "../../src/hooks/useStats";
import { computeStudyInsights } from "../../src/study/computeStudyInsights";
import { useStudySessions, useStudySummary } from "../../src/study/useStudySummary";
import { theme } from "../../src/theme";
import type { HistoryHabit, StatsMonthlyEntry, StatsResponse } from "../../src/types/api";

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

const MAX_BAR_HEIGHT = 112;

function formatMinutes12h(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function monthIndexFromKey(monthKey: string): number {
  const monthPart = Number(monthKey.split("-")[1]);
  if (!Number.isFinite(monthPart)) return 0;
  return Math.max(0, Math.min(11, monthPart - 1));
}

function dayWord(count: number): string {
  return count === 1 ? "day" : "days";
}

export default function StatsScreen() {
  const params = useLocalSearchParams<{ habit?: string }>();
  const isRestoring = useIsRestoring();
  const [habit, setHabit] = useState<HistoryHabit>(
    params.habit === "study" ? "study" : "gym",
  );

  useEffect(() => {
    if (params.habit === "study" || params.habit === "gym") {
      setHabit(params.habit);
    }
  }, [params.habit]);

  const statsQuery = useStats();
  const studySummaryQuery = useStudySummary();
  const studySessionsQuery = useStudySessions();

  const data = statsQuery.data;
  const studySummary = studySummaryQuery.data;
  const studySessions = studySessionsQuery.data?.sessions ?? [];
  const todayIST = useMemo(() => todayDateIST(), []);

  const studyInsights = useMemo(
    () => computeStudyInsights({ sessions: studySessions, summary: studySummary, todayIST }),
    [studySessions, studySummary, todayIST],
  );

  const isStudy = habit === "study";
  const hasCachedData = isStudy ? studySummary != null : data != null;
  const activeFetching = isStudy
    ? studySummaryQuery.isFetching || studySessionsQuery.isFetching
    : statsQuery.isFetching;
  const activeError = isStudy
    ? studySummaryQuery.isError && studySessionsQuery.isError
    : statsQuery.isError;
  const isInitialLoading =
    !hasCachedData && (isRestoring || activeFetching || !activeError);
  const showFullError =
    !hasCachedData && !isRestoring && activeError && !activeFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  const handleBack = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  const handleRefresh = () => {
    if (isStudy) {
      void Promise.all([studySummaryQuery.refetch(), studySessionsQuery.refetch()]);
    } else {
      void statsQuery.refetch();
    }
  };

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && activeFetching}
            onRefresh={handleRefresh}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={22} color={theme.colors.text} strokeWidth={1.75} />
          </Pressable>
          <AppText variant="titleLg" style={styles.title}>
            Stats
          </AppText>
          <View style={styles.headerSpacer} />
        </View>

        {/* Habit switch: Gym | Study */}
        <View style={styles.segmentWrap}>
          {(["gym", "study"] as const).map((item) => {
            const active = habit === item;
            return (
              <Pressable
                key={item}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => {
                  if (item === habit) return;
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setHabit(item);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <AppText
                  variant="bodySemiBold"
                  color={active ? theme.colors.accent : theme.colors.textMuted}
                >
                  {item === "gym" ? "Gym" : "Study"}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {hasCachedData && (
          <CacheStatusBanner
            isFetching={activeFetching}
            isError={activeError}
          />
        )}

        {showFullError && (
          <ErrorState
            title="Couldn't load stats"
            message="Could not load stats. Please try again."
            retryLabel="Retry"
            onRetry={handleRefresh}
          />
        )}

        {isInitialLoading && (
          <StatsSkeleton showWakingText={isSlowLoading} />
        )}

        {!isStudy && data && !data.hasEnoughData && (
          <View style={styles.unlockCard}>
            <View style={styles.unlockIcon}>
              <BarChart3 size={28} color={theme.colors.accent} strokeWidth={1.75} />
            </View>
            <AppText variant="title" style={styles.unlockTitle}>
              {buildingStatsLine(data.totalCheckins)}
            </AppText>
          </View>
        )}

        {!isStudy && data && data.hasEnoughData && (
          <StatsContent data={data} />
        )}

        {isStudy && studySummary && (
          <View style={styles.content}>
            <View style={styles.row}>
              <View style={styles.metricCard}>
                <AppText variant="heading" style={[styles.bigValue, styles.accentValue]}>
                  {String(studySummary.currentStreak)}
                </AppText>
                <AppText variant="caption" color={theme.colors.textMuted}>
                  Current streak
                </AppText>
              </View>

              <View style={styles.bestStreakCard}>
                <LinearGradient
                  colors={[theme.colors.successSoft, theme.colors.surface]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl }]}
                />
                <AppText variant="heading" style={[styles.bigValue, styles.bestValue]}>
                  {String(studySummary.bestStreak)}
                </AppText>
                <AppText variant="caption" color={theme.colors.textMuted}>
                  Best streak
                </AppText>
              </View>
            </View>

            <View style={styles.wideCard}>
              <AppText variant="bodySemiBold">Today</AppText>
              <AppText variant="body" color={theme.colors.textMuted}>
                {formatStudyDuration(studySummary.todayVerifiedSeconds)} of{" "}
                {formatStudyDuration(studySummary.todayGoalSeconds ?? studySummary.goalSeconds)}
              </AppText>
            </View>

            <View style={styles.wideCard}>
              <AppText variant="bodySemiBold">Insights</AppText>
              {studyInsights.sentences.length === 0 ? (
                <AppText variant="body" color={theme.colors.textMuted}>
                  Record a few study sessions to unlock insights.
                </AppText>
              ) : (
                <View style={styles.studyInsightList}>
                  {studyInsights.sentences.map((line) => (
                    <AppText key={line} variant="body" style={styles.studyInsightLine}>
                      {line}
                    </AppText>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

// ─── Main content ─────────────────────────────────────────────────────────────

function StatsContent({ data }: { data: StatsResponse }) {
  const showUpLine = daysShowedUpLine(data.consistency30.done, data.consistency30.scheduled);
  const clampedBarPct =
    data.consistency30.scheduled > 0
      ? Math.max(0, Math.min(100, Math.round((data.consistency30.done / data.consistency30.scheduled) * 100)))
      : 0;

  const avgLine = usualTimeLine(data.avgCheckinMinutes);
  const bestLine = bestDayLine(data.bestWeekday);
  const showInsights = avgLine !== null || bestLine !== null;

  return (
    <View style={styles.content}>
      {/* Top row: Days you showed up + Total workouts */}
      <View style={styles.row}>
        {showUpLine && (
          <View style={styles.metricCard}>
            <AppText variant="captionMedium" color={theme.colors.textMuted}>
              {LABELS.daysShowedUp}
            </AppText>
            <AppText variant="body" color={theme.colors.text} style={styles.metricSentence}>
              {showUpLine}
            </AppText>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${clampedBarPct}%` }]} />
            </View>
          </View>
        )}

        <View style={styles.metricCard}>
          <AppText variant="heading" style={styles.bigValue}>
            {String(data.totalCheckins)}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            {LABELS.totalWorkouts}
          </AppText>
        </View>
      </View>

      {/* Second row: Current streak + Best streak (green) */}
      <View style={styles.row}>
        <View style={styles.metricCard}>
          <AppText variant="heading" style={[styles.bigValue, styles.accentValue]}>
            {String(data.currentStreak)}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Current streak
          </AppText>
        </View>

        <View style={styles.bestStreakCard}>
          <LinearGradient
            colors={[theme.colors.successSoft, theme.colors.surface]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl }]}
          />
          <AppText variant="heading" style={[styles.bigValue, styles.bestValue]}>
            {String(data.bestStreak)}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Best streak
          </AppText>
        </View>
      </View>

      {/* Week card */}
      <WeekCard
        thisWeekDone={data.thisWeek.done}
        thisWeekScheduled={data.thisWeek.scheduled}
        lastWeekDone={data.lastWeek.done}
        lastWeekScheduled={data.lastWeek.scheduled}
      />

      {/* Insight cards (hide any card whose value is null) */}
      {showInsights && (
        <View style={styles.row}>
          {avgLine && (
            <View style={styles.insightCard}>
              <Clock size={18} color={theme.colors.accent} strokeWidth={1.75} />
              <AppText variant="bodyMedium" style={styles.insightSentence}>
                {avgLine}
              </AppText>
            </View>
          )}
          {bestLine && (
            <View style={styles.insightCard}>
              <CalendarDays size={18} color={theme.colors.rest} strokeWidth={1.75} />
              <AppText variant="bodyMedium" style={styles.insightSentence}>
                {bestLine}
              </AppText>
            </View>
          )}
        </View>
      )}

      {/* Monthly bars */}
      <MonthlyBarsCard monthly={data.monthly} />
    </View>
  );
}

// ─── Week card ────────────────────────────────────────────────────────────────

function WeekCard({
  thisWeekDone,
  thisWeekScheduled,
  lastWeekDone,
  lastWeekScheduled,
}: {
  thisWeekDone:      number;
  thisWeekScheduled: number;
  lastWeekDone:      number;
  lastWeekScheduled: number;
}) {
  const pillCount = Math.max(0, thisWeekScheduled);
  const filledCount = Math.max(0, Math.min(thisWeekDone, pillCount));

  return (
    <View style={styles.wideCard}>
      <AppText variant="bodySemiBold" style={styles.weekHeading}>
        {thisWeekLine(thisWeekDone, thisWeekScheduled)}
      </AppText>

      {pillCount > 0 ? (
        <View style={styles.pillRow}>
          {Array.from({ length: pillCount }).map((_, idx) => {
            const isFilled = idx < filledCount;
            return (
              <View
                key={idx}
                style={[styles.pill, isFilled ? styles.pillDone : styles.pillEmpty]}
              />
            );
          })}
        </View>
      ) : (
        <AppText variant="caption" color={theme.colors.textFaint}>
          No gym days yet this week.
        </AppText>
      )}

      <AppText variant="caption" color={theme.colors.textMuted}>
        {lastWeekLine(lastWeekDone, lastWeekScheduled)}
      </AppText>
    </View>
  );
}

// ─── Monthly bars (plain Views, no chart package) ─────────────────────────────

function MonthlyBarsCard({ monthly }: { monthly: StatsMonthlyEntry[] }) {
  const entries = monthly.map((m) => {
    const ratio = m.scheduled > 0 ? Math.max(0, Math.min(m.done / m.scheduled, 1)) : 0;
    const monthIdx = monthIndexFromKey(m.month);
    const monthName = MONTH_NAMES[monthIdx] ?? m.month;
    return { ...m, ratio, monthName, initial: monthName[0] ?? "?" };
  });

  const maxRatio = entries.reduce((max, e) => (e.ratio > max ? e.ratio : max), 0);

  return (
    <View style={styles.wideCard}>
      <AppText variant="bodySemiBold">Last 6 months</AppText>
      <View style={styles.chartRow}>
        {entries.map((entry) => {
          const isBest = maxRatio > 0 && entry.ratio === maxRatio;
          const barHeight =
            entry.ratio > 0 ? Math.max(6, Math.round(entry.ratio * MAX_BAR_HEIGHT)) : 3;
          const a11yLabel = `${entry.monthName}: ${entry.done} of ${entry.scheduled} ${dayWord(entry.scheduled)}`;

          return (
            <View
              key={entry.month}
              style={styles.barCol}
              accessible
              accessibilityLabel={a11yLabel}
            >
              <AppText
                variant="caption"
                color={isBest ? theme.colors.success : theme.colors.textMuted}
                style={styles.barCount}
              >
                {String(entry.done)}
              </AppText>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      height:          barHeight,
                      backgroundColor: isBest ? theme.colors.success : theme.colors.textFaint,
                    },
                  ]}
                />
              </View>
              <AppText variant="caption" color={theme.colors.textFaint} style={styles.barLabel}>
                {entry.initial}
              </AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function StatsSkeleton({ showWakingText }: { showWakingText: boolean }) {
  return (
    <View style={styles.content}>
      <View style={styles.row}>
        <Skeleton height={132} borderRadius={theme.radius.xl} style={styles.flexOne} />
        <Skeleton height={132} borderRadius={theme.radius.xl} style={styles.flexOne} />
      </View>
      <View style={styles.row}>
        <Skeleton height={108} borderRadius={theme.radius.xl} style={styles.flexOne} />
        <Skeleton height={108} borderRadius={theme.radius.xl} style={styles.flexOne} />
      </View>
      <Skeleton height={116} borderRadius={theme.radius.xl} />
      <Skeleton height={192} borderRadius={theme.radius.xl} />
      {showWakingText && (
        <AppText variant="caption" color={theme.colors.textMuted} style={styles.wakingText}>
          {WAKING_MESSAGE}
        </AppText>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.screenPadding,
    paddingTop:        12,
    paddingBottom:     36,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    marginBottom:   20,
  },
  backBtn: {
    width:           44,
    height:          44,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  headerSpacer: {
    width: 44,
  },
  title: {
    fontFamily: theme.fonts.heading,
    fontSize:   20,
    color:      theme.colors.text,
  },
  segmentWrap: {
    flexDirection:   "row",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.full,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         4,
    marginBottom:    16,
  },
  segmentBtn: {
    flex:            1,
    minHeight:       40,
    borderRadius:    theme.radius.full,
    alignItems:      "center",
    justifyContent:  "center",
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.accentSoft,
  },
  studyInsightList: {
    gap: 10,
  },
  studyInsightLine: {
    lineHeight:  21,
    fontVariant: ["tabular-nums"],
  },
  content: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    gap:           12,
  },
  flexOne: {
    flex: 1,
  },
  metricCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         18,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             4,
  },
  bestStreakCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.successLine,
    padding:         18,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             4,
    overflow:        "hidden",
  },
  bigValue: {
    fontSize:    34,
    fontVariant: ["tabular-nums"],
    color:       theme.colors.text,
  },
  accentValue: {
    color: theme.colors.accent,
  },
  bestValue: {
    color: theme.colors.success,
  },
  progressTrack: {
    width:           "100%",
    height:          6,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
    marginTop:       8,
  },
  progressFill: {
    height:          "100%",
    borderRadius:    3,
    backgroundColor: theme.colors.accent,
  },
  wideCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         18,
    gap:             12,
  },
  weekHeading: {
    fontVariant: ["tabular-nums"],
  },
  pillRow: {
    flexDirection: "row",
    gap:           8,
  },
  pill: {
    flex:         1,
    height:       12,
    borderRadius: theme.radius.full,
    borderWidth:  1,
  },
  pillDone: {
    backgroundColor: theme.colors.success,
    borderColor:     theme.colors.success,
  },
  pillEmpty: {
    backgroundColor: theme.colors.surfaceRaised,
    borderColor:     theme.colors.border,
  },
  insightCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             6,
  },
  insightValue: {
    fontFamily:  theme.fonts.heading,
    fontSize:    18,
    fontVariant: ["tabular-nums"],
    color:       theme.colors.text,
    textAlign:   "center",
  },
  metricSentence: {
    textAlign:  "center",
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
  insightSentence: {
    textAlign:  "center",
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
  chartRow: {
    flexDirection:  "row",
    alignItems:     "flex-end",
    justifyContent: "space-between",
    gap:            8,
    paddingTop:     8,
  },
  barCol: {
    flex:       1,
    alignItems: "center",
    gap:        6,
  },
  barCount: {
    fontVariant: ["tabular-nums"],
    fontSize:    12,
  },
  barTrack: {
    width:          "100%",
    height:         MAX_BAR_HEIGHT,
    justifyContent: "flex-end",
    alignItems:     "center",
  },
  barFill: {
    width:        "62%",
    borderRadius: theme.radius.sm,
  },
  barLabel: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   12,
  },
  unlockCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         28,
    alignItems:      "center",
    gap:             12,
    marginTop:       16,
  },
  unlockIcon: {
    width:           60,
    height:          60,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    4,
  },
  unlockTitle: {
    textAlign:  "center",
    lineHeight: 26,
  },
  unlockSub: {
    textAlign:   "center",
    fontVariant: ["tabular-nums"],
  },
  wakingText: {
    marginTop:         8,
    textAlign:         "center",
    lineHeight:        20,
    paddingHorizontal: 12,
  },
});
