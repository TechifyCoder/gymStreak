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
import React from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useIsRestoring } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { ChevronLeft, Clock, CalendarDays, BarChart3 } from "lucide-react-native";

import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { useStats } from "../../src/hooks/useStats";
import { theme } from "../../src/theme";
import type { StatsMonthlyEntry, StatsResponse } from "../../src/types/api";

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
  const isRestoring = useIsRestoring();
  const statsQuery = useStats();
  const data = statsQuery.data;

  const hasCachedData = data != null;
  const isInitialLoading =
    !hasCachedData && (isRestoring || statsQuery.isFetching || !statsQuery.isError);
  const showFullError =
    !hasCachedData && !isRestoring && statsQuery.isError && !statsQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  const handleBack = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && statsQuery.isRefetching}
            onRefresh={() => void statsQuery.refetch()}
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

        {hasCachedData && (
          <CacheStatusBanner
            isFetching={statsQuery.isFetching}
            isError={statsQuery.isError}
          />
        )}

        {showFullError && (
          <ErrorState
            title="Couldn't load stats"
            message="Could not load stats. Please try again."
            retryLabel="Retry"
            onRetry={() => void statsQuery.refetch()}
          />
        )}

        {isInitialLoading && (
          <StatsSkeleton showWakingText={isSlowLoading} />
        )}

        {data && !data.hasEnoughData && (
          <View style={styles.unlockCard}>
            <View style={styles.unlockIcon}>
              <BarChart3 size={28} color={theme.colors.accent} strokeWidth={1.75} />
            </View>
            <AppText variant="title" style={styles.unlockTitle}>
              Building your stats - check in for 7 days to unlock them
            </AppText>
            <AppText variant="body" color={theme.colors.textMuted} style={styles.unlockSub}>
              {data.totalCheckins} {dayWord(data.totalCheckins)} done so far
            </AppText>
          </View>
        )}

        {data && data.hasEnoughData && (
          <StatsContent data={data} />
        )}
      </ScrollView>
    </Screen>
  );
}

// ─── Main content ─────────────────────────────────────────────────────────────

function StatsContent({ data }: { data: StatsResponse }) {
  const consistencyPct = data.consistency30.percent;
  const clampedBarPct = consistencyPct !== null ? Math.max(0, Math.min(100, consistencyPct)) : 0;

  const hasAvgTime = data.avgCheckinMinutes !== null;
  const hasBestDay = data.bestWeekday !== null;
  const showInsights = hasAvgTime || hasBestDay;

  return (
    <View style={styles.content}>
      {/* Top row: Consistency + Total check-ins */}
      <View style={styles.row}>
        <View style={styles.metricCard}>
          <AppText variant="heading" style={styles.bigValue}>
            {consistencyPct !== null ? `${consistencyPct}%` : "—"}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Consistency
          </AppText>
          <AppText variant="caption" color={theme.colors.textFaint}>
            last 30 days
          </AppText>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${clampedBarPct}%` }]} />
          </View>
        </View>

        <View style={styles.metricCard}>
          <AppText variant="heading" style={styles.bigValue}>
            {String(data.totalCheckins)}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Total check-ins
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
          {hasAvgTime && data.avgCheckinMinutes !== null && (
            <View style={styles.insightCard}>
              <Clock size={18} color={theme.colors.accent} strokeWidth={1.75} />
              <AppText variant="titleLg" style={styles.insightValue}>
                {formatMinutes12h(data.avgCheckinMinutes)}
              </AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                Average check-in time
              </AppText>
            </View>
          )}
          {hasBestDay && data.bestWeekday !== null && (
            <View style={styles.insightCard}>
              <CalendarDays size={18} color={theme.colors.rest} strokeWidth={1.75} />
              <AppText variant="titleLg" style={styles.insightValue}>
                {WEEKDAY_NAMES[data.bestWeekday.weekday] ?? "—"}
              </AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                Best day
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
        This week {thisWeekDone} of {thisWeekScheduled}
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
          No scheduled days yet
        </AppText>
      )}

      <AppText variant="caption" color={theme.colors.textMuted}>
        Last week: {lastWeekDone} of {lastWeekScheduled}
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
