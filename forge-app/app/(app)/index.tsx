import React, { useEffect, useRef } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router } from "expo-router";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { MapPin, Shield } from "lucide-react-native";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Avatar } from "../../src/components/Avatar";
import { Card } from "../../src/components/Card";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { Skeleton } from "../../src/components/Skeleton";
import { StreakRing } from "../../src/components/StreakRing";
import { WeekStrip } from "../../src/components/WeekStrip";
import { api, ApiError } from "../../src/api/client";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys } from "../../src/lib/queryClient";
import { getMotivationLine } from "../../src/lib/motivation";
import { firstName, timeGreeting } from "../../src/lib/utils";
import type { GymSummary } from "../../src/types/api";

// ─── Today's date string (used only for stable motivation line) ───────────────
function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

// ─── Main screen ──────────────────────────────────────────────────────────────
export default function HomeScreen() {
  const { user } = useAuth();
  const isRestoring = useIsRestoring();
  const mountTimeRef = useRef<number>(Date.now());
  const celebratedRef = useRef<number | null>(null);

  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });

  const summary = summaryQuery.data;
  const hasCachedData = summary != null;
  const isInitialLoading = !hasCachedData && (isRestoring || summaryQuery.isFetching || !summaryQuery.isError);
  const showFullError = !hasCachedData && !isRestoring && summaryQuery.isError && !summaryQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  // Celebrate milestone only on fresh data fetched during this session
  useEffect(() => {
    const milestone = summary?.justReachedMilestone;
    if (
      milestone &&
      !summaryQuery.isFetching &&
      !summaryQuery.isError &&
      summaryQuery.dataUpdatedAt > mountTimeRef.current &&
      celebratedRef.current !== milestone
    ) {
      celebratedRef.current = milestone;
      router.push({
        pathname: "/(app)/milestone",
        params: { n: String(milestone) },
      });
    }
  }, [
    summary?.justReachedMilestone,
    summaryQuery.isFetching,
    summaryQuery.isError,
    summaryQuery.dataUpdatedAt,
  ]);

  const handleCheckin = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/(app)/checkin");
  };

  const handleSetLocation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/(app)/set-gym-location");
  };

  const handleRetry = () => {
    void summaryQuery.refetch();
  };

  const today = todayStr();
  const motiv = summary
    ? getMotivationLine(today, {
        checkedInToday:  summary.checkedInToday,
        todayIsRestDay:  summary.todayIsRestDay,
        currentStreak:   summary.currentStreak,
        daysToMilestone: summary.nextMilestone?.daysToGo ?? null,
      })
    : null;

  // ── Determine action button state ─────────────────────────────────────────
  const actionState: "checkin" | "done" | "rest" | "no-location" | "loading" =
    !summary                 ? "loading"
    : !summary.hasLocation   ? "no-location"
    : summary.todayIsRestDay ? "rest"
    : summary.checkedInToday ? "done"
    : "checkin";

  const ACTION_LABEL: Record<typeof actionState, string> = {
    "checkin":     "Check in at the gym",
    "done":        "Checked in today ✓",
    "rest":        "Rest day — recharge",
    "no-location": "Set your gym location",
    "loading":     "Loading…",
  };

  const graceRemaining =
    summary && typeof summary.graceRemainingThisMonth === "number"
      ? summary.graceRemainingThisMonth
      : null;
  const graceAllowance = summary?.graceAllowance ?? 3;
  const graceChip =
    graceRemaining === null
      ? null
      : graceRemaining === 0
        ? {
            label: "No grace left this month",
            color: theme.colors.danger,
            bg: "rgba(255, 92, 92, 0.1)",
            border: "rgba(255, 92, 92, 0.25)",
          }
        : graceRemaining === 1
          ? {
              label: "Last grace day this month",
              color: theme.colors.grace,
              bg: "rgba(255, 176, 32, 0.12)",
              border: "rgba(255, 176, 32, 0.3)",
            }
          : {
              label: `Grace ${graceRemaining} of ${graceAllowance} left`,
              color: theme.colors.grace,
              bg: "rgba(255, 176, 32, 0.12)",
              border: "rgba(255, 176, 32, 0.3)",
            };

  const skipWarning =
    summary &&
    !summary.checkedInToday &&
    !summary.todayIsRestDay &&
    summary.hasLocation
      ? summary.todayMissOutcome === "reset"
        ? "Skip today and your streak resets to 0"
        : summary.todayMissOutcome === "forgiven"
          ? `Skip today and a grace day is used (${Math.max(0, (summary.graceRemainingThisMonth ?? 0) - 1)} left)`
          : null
      : null;

  const errorMsg =
    summaryQuery.error instanceof ApiError
      ? summaryQuery.error.message
      : "Could not load your data.";

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && summaryQuery.isRefetching}
            onRefresh={handleRetry}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* ── Header (never blocked on network) ────────────────────────── */}
        <View style={styles.header}>
          <View>
            <AppText variant="captionMedium" color={theme.colors.textFaint}>
              {timeGreeting()},
            </AppText>
            <AppText variant="titleLg">{firstName(user?.name)}</AppText>
          </View>
          <Avatar uri={user?.avatarUrl} name={user?.name} size={42} />
        </View>

        {/* ── Subtle cache status banner (only when cached data exists) ── */}
        {hasCachedData && (
          <CacheStatusBanner
            isFetching={summaryQuery.isFetching}
            isError={summaryQuery.isError}
          />
        )}

        {/* ── Full error state (only when no cache & all retries failed) ─ */}
        {showFullError && (
          <ErrorState
            title="Couldn't load data"
            message={errorMsg}
            retryLabel="Retry"
            onRetry={handleRetry}
          />
        )}

        {/* ── Loading skeleton (no cached data yet) ────────────────────── */}
        {isInitialLoading && (
          <View style={styles.skeletonWrap}>
            <Skeleton width={220} height={220} borderRadius={110} style={styles.ringSkelly} />
            <Skeleton width={200} height={18} borderRadius={9}  style={{ marginTop: 24 }} />
            <Skeleton width={280} height={56} borderRadius={18} style={{ marginTop: 32 }} />
            {isSlowLoading && (
              <AppText
                variant="caption"
                color={theme.colors.textMuted}
                style={styles.wakingText}
              >
                {WAKING_MESSAGE}
              </AppText>
            )}
          </View>
        )}

        {/* ── Streak ring hero ─────────────────────────────────────────── */}
        {summary && (
          <>
            <View style={styles.hero}>
              <StreakRing
                streak={summary.currentStreak}
                target={summary.nextMilestone?.target ?? Math.max(summary.currentStreak + 1, 3)}
              />

              {/* Grace days chip */}
              {graceChip && (
                <View
                  style={[
                    styles.graceChip,
                    { backgroundColor: graceChip.bg, borderColor: graceChip.border },
                  ]}
                >
                  <Shield size={13} color={graceChip.color} strokeWidth={1.75} />
                  <AppText variant="captionMedium" color={graceChip.color}>
                    {graceChip.label}
                  </AppText>
                </View>
              )}

              {/* Motivation line */}
              <AppText
                variant="body"
                color={theme.colors.textMuted}
                style={styles.motiv}
              >
                {motiv}
              </AppText>

              {/* Stat row */}
              <View style={styles.statRow}>
                <StatCard label="Best streak" value={String(summary.bestStreak)} />
                <StatCard label="Total check-ins" value={String(summary.totalCheckins)} />
              </View>
            </View>

            {/* ── Week strip ───────────────────────────────────────────── */}
            <View style={styles.section}>
              <AppText variant="captionMedium" color={theme.colors.textFaint} style={styles.sectionLabel}>
                THIS WEEK
              </AppText>
              <WeekStrip week={summary.week} />
            </View>

            {/* ── Streak broken notice ─────────────────────────────────── */}
            {!summary.checkedInToday && !summary.todayIsRestDay && summary.currentStreak === 0 && summary.totalCheckins > 0 && (
              <Card style={styles.brokenCard}>
                <AppText variant="bodySemiBold">Fresh start.</AppText>
                <AppText variant="body" color={theme.colors.textMuted} style={{ marginTop: 4 }}>
                  Your best was {summary.bestStreak} {summary.bestStreak === 1 ? "day" : "days"}.
                  Build a new streak starting today.
                </AppText>
              </Card>
            )}

            {/* ── Next milestone hint ──────────────────────────────────── */}
            {summary.nextMilestone && !summary.checkedInToday && !summary.todayIsRestDay && (
              <View style={styles.milestoneRow}>
                <AppText variant="caption" color={theme.colors.textFaint}>
                  {summary.nextMilestone.daysToGo} more {summary.nextMilestone.daysToGo === 1 ? "day" : "days"} to{" "}
                  <AppText variant="captionMedium" color={theme.colors.accent}>
                    {summary.nextMilestone.target}-day milestone
                  </AppText>
                </AppText>
              </View>
            )}
          </>
        )}

        {/* ── Action button ────────────────────────────────────────────── */}
        {!showFullError && (
          <View style={styles.actionWrap}>
            {skipWarning && (
              <AppText
                variant="caption"
                color={
                  summary?.todayMissOutcome === "reset"
                    ? theme.colors.danger
                    : theme.colors.textMuted
                }
                style={styles.skipWarning}
              >
                {skipWarning}
              </AppText>
            )}
            {actionState === "no-location" ? (
              <PrimaryButton onPress={handleSetLocation} icon={<MapPin size={18} color="#fff" strokeWidth={1.75} />}>
                {ACTION_LABEL["no-location"]}
              </PrimaryButton>
            ) : (
              <PrimaryButton
                onPress={actionState === "checkin" ? handleCheckin : () => {}}
                loading={actionState === "loading"}
                disabled={actionState === "done" || actionState === "rest"}
              >
                {ACTION_LABEL[actionState]}
              </PrimaryButton>
            )}
          </View>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <AppText variant="heading" style={styles.statValue}>{value}</AppText>
      <AppText variant="caption" color={theme.colors.textFaint}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.screenPadding,
    paddingTop:        16,
  },
  header: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
    marginBottom:   20,
  },
  skeletonWrap: {
    alignItems: "center",
    gap: 12,
    paddingTop: 32,
  },
  ringSkelly: {
    alignSelf: "center",
  },
  wakingText: {
    marginTop: 12,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 280,
  },
  hero: {
    alignItems: "center",
    gap: 20,
    marginBottom: 32,
  },
  graceChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    marginTop: -6,
  },
  motiv: {
    textAlign:  "center",
    lineHeight: 22,
    maxWidth:   280,
  },
  statRow: {
    flexDirection: "row",
    gap:           12,
    width:         "100%",
  },
  statCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    alignItems:      "center",
    gap:             4,
  },
  statValue: {
    fontSize: 32,
    color:    theme.colors.text,
  },
  section: {
    marginBottom: 20,
    gap: 12,
  },
  sectionLabel: {
    letterSpacing: 1,
  },
  brokenCard: {
    marginBottom: 16,
    padding: 16,
  },
  milestoneRow: {
    alignItems:   "center",
    marginBottom: 16,
  },
  actionWrap: {
    marginTop: 8,
    gap: 10,
  },
  skipWarning: {
    textAlign: "center",
  },
});
