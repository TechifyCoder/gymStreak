/**
 * Stats screen — graph-first view for Gym and Study with very little text.
 *
 * Route: app/(app)/stats.tsx
 * Uses pure presentational components under src/components/graphs/ and C2a stats fields.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useIsRestoring } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { CircleGrid } from "../../src/components/graphs/CircleGrid";
import { CircleRow } from "../../src/components/graphs/CircleRow";
import { HBarList } from "../../src/components/graphs/HBarList";
import { VBarChart } from "../../src/components/graphs/VBarChart";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import {
  LABELS,
  MONTHS_GRAPH_CAPTION,
  bestDayLine,
  daysShowedUpLine,
  monthBarLabel,
  statsUnlockLine,
  thisWeekLine,
  usualTimeBucketLine,
} from "../../src/copy/insights";
import { todayDateIST } from "../../src/hooks/useMonthHistory";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { useStats } from "../../src/hooks/useStats";
import { StudyStatsView } from "../../src/study/StudyStatsView";
import { useStudySessions, useStudySummary } from "../../src/study/useStudySummary";
import { theme } from "../../src/theme";
import type { HistoryHabit, StatsResponse } from "../../src/types/api";

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"] as const;
const WEEKDAY_FULL = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
] as const;

function weekdayMondayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 6 : wd - 1;
}

function shortMonthName(monthKey: string): string {
  const idx = Number(monthKey.split("-")[1]) - 1;
  return MONTH_SHORT[Math.max(0, Math.min(11, idx))] ?? monthKey;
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
  const todayIST = useMemo(() => todayDateIST(), []);

  const isStudy = habit === "study";
  const gymData = statsQuery.data;
  const studySummary = studySummaryQuery.data;
  const studySessions = studySessionsQuery.data?.sessions ?? [];

  const hasCachedData = isStudy ? studySummary != null : gymData != null;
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
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.back();
            }}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back-outline" size={24} color={theme.colors.text} />
          </Pressable>
          <AppText style={styles.screenTitle}>Stats</AppText>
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
                  style={styles.segmentText}
                  color={active ? theme.colors.accent : theme.colors.textMuted}
                >
                  {item === "gym" ? "Gym" : "Study"}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {hasCachedData && (
          <CacheStatusBanner isFetching={activeFetching} isError={activeError} />
        )}

        {showFullError && (
          <ErrorState
            title="Couldn't load stats"
            message="Could not load stats. Please try again."
            retryLabel="Retry"
            onRetry={handleRefresh}
          />
        )}

        {isInitialLoading && <StatsSkeleton showWakingText={isSlowLoading} />}

        {!isStudy && gymData && !gymData.hasEnoughData && (
          <View style={styles.unlockCard}>
            <View style={styles.unlockIcon}>
              <Ionicons name="stats-chart-outline" size={24} color={theme.colors.accent} />
            </View>
            <AppText style={styles.unlockTitle}>
              {statsUnlockLine(gymData.totalCheckins)}
            </AppText>
          </View>
        )}

        {!isStudy && gymData && gymData.hasEnoughData && (
          <GymGraphs data={gymData} todayIST={todayIST} />
        )}

        {isStudy && studySummary && (
          <StudyStatsView
            summary={studySummary}
            sessions={studySessions}
            todayIST={todayIST}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

// ─── Gym graphs (strictly 5 graphs max) ───────────────────────────────────────

function GymGraphs({ data, todayIST }: { data: StatsResponse; todayIST: string }) {
  const showUpCaption = daysShowedUpLine(data.consistency30.done, data.consistency30.scheduled);
  const barPct =
    data.consistency30.scheduled > 0
      ? Math.max(0, Math.min(100, Math.round((data.consistency30.done / data.consistency30.scheduled) * 100)))
      : 0;

  const currentMonthKey = todayIST.slice(0, 7);
  const monthItems = [...data.monthly]
    .reverse()
    .map((m) => {
      const name = shortMonthName(m.month);
      const isCurrent = m.month === currentMonthKey;
      const rightLabel = monthBarLabel(m.done, m.scheduled, isCurrent);
      return {
        key:                m.month,
        label:              name,
        value:              m.done,
        max:                Math.max(m.scheduled, m.done, 1),
        rightLabel,
        accessibilityLabel: `${name}: ${rightLabel}`,
      };
    });

  // Time of day (hidden if total < 7)
  const tb = data.timeBuckets;
  const tbTotal = tb ? tb.morning + tb.afternoon + tb.evening + tb.night : 0;
  const tbMax = tb ? Math.max(tb.morning, tb.afternoon, tb.evening, tb.night) : 0;
  const tbCaption = usualTimeBucketLine(tb);
  const tbBars = tb && tbTotal >= 7
    ? [
        { key: "morning", label: "Morning", value: tb.morning },
        { key: "afternoon", label: "Afternoon", value: tb.afternoon },
        { key: "evening", label: "Evening", value: tb.evening },
        { key: "night", label: "Night", value: tb.night },
      ].map((b) => ({
        ...b,
        highlight:          b.value === tbMax && tbMax > 0,
        accessibilityLabel: `${b.label}: ${b.value}`,
      }))
    : null;

  // Best day (hidden if total < 7)
  const wc = data.weekdayCounts;
  const wcTotal = wc ? wc.reduce((s, n) => s + n, 0) : 0;
  const wcMax = wc ? Math.max(...wc) : 0;
  const bestDayCaption = bestDayLine(data.bestWeekday);
  const wcBars = wc && wc.length === 7 && wcTotal >= 7
    ? wc.map((count, idx) => ({
        key:                String(idx),
        label:              WEEKDAY_SHORT[idx] ?? "",
        value:              count,
        highlight:          count === wcMax && wcMax > 0,
        tapReadout:         `${WEEKDAY_FULL[idx]}: ${count}`,
        accessibilityLabel: `${WEEKDAY_FULL[idx]}: ${count}`,
      }))
    : null;

  const todayIdx = weekdayMondayIndex(todayIST);
  const weekCaption = thisWeekLine(data.thisWeek.done, data.thisWeek.scheduled);

  return (
    <View style={styles.content}>
      {/* a) Header cards (two only) */}
      <View style={styles.row}>
        <View style={styles.headerCard}>
          <AppText style={styles.cardValue}>
            {data.consistency30.done} of {data.consistency30.scheduled}
          </AppText>
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            {LABELS.daysShowedUp}
          </AppText>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${barPct}%` }]} />
          </View>
        </View>

        <View style={styles.headerCard}>
          <AppText style={styles.cardValue}>{String(data.totalCheckins)}</AppText>
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            {LABELS.totalWorkouts}
          </AppText>
        </View>
      </View>

      {/* b) This week + Last week (Graph 1) */}
      {data.weeks && (
        <View style={styles.card}>
          <AppText style={styles.title}>This week</AppText>
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            {weekCaption}
          </AppText>
          <CircleRow
            rows={[
              { label: "This week", statuses: data.weeks.thisWeek, todayIndex: todayIdx },
              { label: "Last week", statuses: data.weeks.lastWeek },
            ]}
            accessibilityLabel={weekCaption}
          />
        </View>
      )}

      {/* c) Last 30 days circles (Graph 2) */}
      {data.last30 && (
        <View style={styles.card}>
          <AppText style={styles.title}>Last 30 days</AppText>
          {showUpCaption && (
            <AppText style={styles.caption} color={theme.colors.textMuted}>
              {showUpCaption}
            </AppText>
          )}
          <CircleGrid
            points={data.last30}
            todayDate={todayIST}
            accessibilityLabel={showUpCaption ?? "Last 30 days"}
          />
        </View>
      )}

      {/* d) Months horizontal bars (Graph 3) */}
      <View style={styles.card}>
        <AppText style={styles.title}>Months</AppText>
        <AppText style={styles.caption} color={theme.colors.textMuted}>
          {MONTHS_GRAPH_CAPTION}
        </AppText>
        <HBarList
          items={monthItems}
          accessibilityLabel={MONTHS_GRAPH_CAPTION}
        />
      </View>

      {/* e) Time of day (Graph 4) */}
      {tbBars && (
        <View style={styles.card}>
          <AppText style={styles.title}>Time of day</AppText>
          {tbCaption && (
            <AppText style={styles.caption} color={theme.colors.textMuted}>
              {tbCaption}
            </AppText>
          )}
          <VBarChart
            items={tbBars}
            chartHeight={96}
            showValuesOnTop
            accessibilityLabel={tbCaption ?? "Time of day counts"}
          />
        </View>
      )}

      {/* f) Best day (Graph 5) */}
      {wcBars && (
        <View style={styles.card}>
          <AppText style={styles.title}>Best day</AppText>
          {bestDayCaption && (
            <AppText style={styles.caption} color={theme.colors.textMuted}>
              {bestDayCaption}
            </AppText>
          )}
          <VBarChart
            items={wcBars}
            chartHeight={96}
            showValuesOnTop
            accessibilityLabel={bestDayCaption ?? "Weekday counts"}
          />
        </View>
      )}
    </View>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function StatsSkeleton({ showWakingText }: { showWakingText: boolean }) {
  return (
    <View style={styles.content}>
      <View style={styles.row}>
        <Skeleton height={96} borderRadius={theme.radius.xl} style={styles.flexOne} />
        <Skeleton height={96} borderRadius={theme.radius.xl} style={styles.flexOne} />
      </View>
      <Skeleton height={132} borderRadius={theme.radius.xl} />
      <Skeleton height={220} borderRadius={theme.radius.xl} />
      <Skeleton height={192} borderRadius={theme.radius.xl} />
      {showWakingText && (
        <AppText style={styles.wakingText} color={theme.colors.textMuted}>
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
    paddingHorizontal: theme.spacing.lg,
    paddingTop:        12,
    paddingBottom:     32,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    marginBottom:   16,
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
  screenTitle: {
    fontFamily: theme.fonts.headingSemi,
    fontSize:   theme.fontSize.title,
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
    flex:           1,
    minHeight:      44,
    borderRadius:   theme.radius.full,
    alignItems:     "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.accentSoft,
  },
  segmentText: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.body,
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
  headerCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             4,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             12,
  },
  title: {
    fontFamily: theme.fonts.headingSemi,
    fontSize:   theme.fontSize.title,
    color:      theme.colors.text,
  },
  cardValue: {
    fontFamily:  theme.fonts.headingSemi,
    fontSize:    theme.fontSize.title,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  caption: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
    lineHeight: 18,
  },
  progressTrack: {
    width:           "100%",
    height:          6,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
    marginTop:       8,
  },
  progressFill: {
    height:          "100%",
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.success,
  },
  unlockCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         24,
    alignItems:      "center",
    gap:             12,
  },
  unlockIcon: {
    width:           48,
    height:          48,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    alignItems:      "center",
    justifyContent:  "center",
  },
  unlockTitle: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
    textAlign:  "center",
  },
  wakingText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
    textAlign:  "center",
    marginTop:  8,
  },
});
