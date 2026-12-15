import React, { useEffect, useRef } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Award, BarChart3, ChevronRight, MapPin, Shield } from "lucide-react-native";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Avatar } from "../../src/components/Avatar";
import { Badge } from "../../src/components/Badge";
import { Card } from "../../src/components/Card";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { Skeleton } from "../../src/components/Skeleton";
import { StreakRing } from "../../src/components/StreakRing";
import { WeekStrip } from "../../src/components/WeekStrip";
import { api, ApiError } from "../../src/api/client";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { initOrFindUnseenBadges } from "../../src/lib/badgeStorage";
import { queryKeys } from "../../src/lib/queryClient";
import { getMotivationLine } from "../../src/lib/motivation";
import { firstName, timeGreeting } from "../../src/lib/utils";
import type { BadgesResponse, GymSummary } from "../../src/types/api";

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
  const celebratedRef = useRef<string | null>(null);

  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });

  const badgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  const summary = summaryQuery.data;
  const badgesData = badgesQuery.data;
  const hasCachedData = summary != null;
  const isInitialLoading = !hasCachedData && (isRestoring || summaryQuery.isFetching || !summaryQuery.isError);
  const showFullError = !hasCachedData && !isRestoring && summaryQuery.isError && !summaryQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  // Initialize seenBadges silently on first v1.2 run; celebrate unseen badges thereafter
  useEffect(() => {
    if (!user?.id || !badgesData || badgesQuery.isFetching || badgesQuery.isError) return;

    const earnedMilestones = badgesData.badges
      .filter((b) => b.earned)
      .map((b) => b.milestone)
      .sort((a, b) => a - b);

    let cancelled = false;
    void (async () => {
      const unseen = await initOrFindUnseenBadges(user.id, earnedMilestones);
      if (cancelled || unseen.length === 0) return;

      const key = unseen.join(",");
      if (celebratedRef.current === key) return;
      celebratedRef.current = key;

      const highest = unseen[unseen.length - 1]!;
      const highestBadge = badgesData.badges.find((b) => b.milestone === highest);

      router.push({
        pathname: "/(app)/milestone",
        params: {
          n:      String(highest),
          tier:   highestBadge?.tier ?? "bronze",
          unseen: key,
        },
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id, badgesData, badgesQuery.isFetching, badgesQuery.isError]);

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
    void badgesQuery.refetch();
  };

  const handleOpenBadges = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/(app)/badges");
  };

  const earnedBadgesCount = badgesData ? badgesData.badges.filter((b) => b.earned).length : 0;
  const totalBadgesCount = badgesData ? badgesData.badges.length : 0;
  const nextBadgeItem = badgesData?.nextMilestone != null
    ? badgesData.badges.find((b) => b.milestone === badgesData.nextMilestone) ?? null
    : null;
  const nextBadgeProgress =
    badgesData && badgesData.nextMilestone && badgesData.nextMilestone > 0
      ? Math.min(Math.max(badgesData.currentStreak / badgesData.nextMilestone, 0), 1)
      : badgesData && badgesData.nextMilestone === null && totalBadgesCount > 0
        ? 1
        : 0;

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
              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push("/(app)/history");
                }}
                accessibilityRole="button"
                accessibilityLabel="Open history calendar"
              >
                <StreakRing
                  streak={summary.currentStreak}
                  target={summary.nextMilestone?.target ?? Math.max(summary.currentStreak, 1)}
                />
              </Pressable>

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
                <BestStreakStatCard
                  value={summary.bestStreak}
                  isPersonalBest={summary.currentStreak === summary.bestStreak && summary.currentStreak > 0}
                />
                <StatCard label="Total check-ins" value={String(summary.totalCheckins)} />
              </View>

              <Pressable
                style={styles.statsLink}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push("/(app)/stats");
                }}
                accessibilityRole="button"
                accessibilityLabel="Open stats"
              >
                <BarChart3 size={15} color={theme.colors.accent} strokeWidth={1.75} />
                <AppText variant="captionMedium" color={theme.colors.textMuted}>
                  View stats
                </AppText>
                <ChevronRight size={14} color={theme.colors.textFaint} strokeWidth={1.75} />
              </Pressable>
            </View>

            {/* ── Badges card ──────────────────────────────────────────── */}
            <Pressable style={styles.badgesCard} onPress={handleOpenBadges}>
              <View style={styles.badgesCardTop}>
                <View style={styles.badgesTitleRow}>
                  <Award size={16} color={theme.colors.text} strokeWidth={1.75} />
                  <AppText variant="bodySemiBold">Badges</AppText>
                </View>
                <View style={styles.badgesCountRow}>
                  <AppText variant="captionMedium" color={theme.colors.textMuted}>
                    {badgesData
                      ? `${earnedBadgesCount} of ${totalBadgesCount} earned`
                      : badgesQuery.isError
                        ? "Tap to view"
                        : "Loading..."}
                  </AppText>
                  <ChevronRight size={15} color={theme.colors.textFaint} strokeWidth={1.75} />
                </View>
              </View>

              {badgesData && (
                <View style={styles.badgesPreviewRow}>
                  {nextBadgeItem ? (
                    <>
                      <Badge
                        milestone={nextBadgeItem.milestone}
                        tier={nextBadgeItem.tier}
                        earned={false}
                        currentStreak={badgesData.currentStreak}
                        size={42}
                      />
                      <View style={styles.badgesProgressCol}>
                        <AppText variant="captionMedium" color={theme.colors.text}>
                          Next: {nextBadgeItem.milestone}-day {theme.badgeTiers[nextBadgeItem.tier].label}
                        </AppText>
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${Math.round(nextBadgeProgress * 100)}%`,
                                backgroundColor: theme.badgeTiers[nextBadgeItem.tier].color,
                              },
                            ]}
                          />
                        </View>
                        <AppText variant="caption" color={theme.colors.textFaint}>
                          {badgesData.daysToNext ?? Math.max(0, nextBadgeItem.milestone - badgesData.currentStreak)}{" "}
                          {(badgesData.daysToNext ?? Math.max(0, nextBadgeItem.milestone - badgesData.currentStreak)) === 1
                            ? "day"
                            : "days"}{" "}
                          to go
                        </AppText>
                      </View>
                    </>
                  ) : (
                    <AppText variant="caption" color={theme.colors.textMuted}>
                      All badges unlocked. View your collection.
                    </AppText>
                  )}
                </View>
              )}
            </Pressable>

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

function BestStreakStatCard({
  value,
  isPersonalBest,
}: {
  value: number;
  isPersonalBest: boolean;
}) {
  return (
    <View style={styles.bestStatCard}>
      <LinearGradient
        colors={["rgba(61, 220, 151, 0.14)", theme.colors.surface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl }]}
      />
      <AppText variant="heading" style={styles.bestStatValue}>{String(value)}</AppText>
      <AppText variant="caption" color={theme.colors.textFaint}>Best streak</AppText>
      {isPersonalBest && (
        <View style={styles.pbChip}>
          <AppText variant="caption" color={theme.colors.success} style={styles.pbChipText}>
            Personal best
          </AppText>
        </View>
      )}
    </View>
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
  statsLink: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               6,
    paddingHorizontal: 14,
    paddingVertical:   10,
    minHeight:         44,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.surface,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    marginTop:         -6,
  },
  statCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             4,
  },
  bestStatCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     "rgba(61, 220, 151, 0.35)",
    padding:         16,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             4,
    overflow:        "hidden",
  },
  statValue: {
    fontSize: 32,
    color:    theme.colors.text,
  },
  bestStatValue: {
    fontSize: 32,
    color:    theme.colors.success,
  },
  pbChip: {
    marginTop:         2,
    paddingHorizontal: 8,
    paddingVertical:   2,
    borderRadius:      theme.radius.full,
    backgroundColor:   "rgba(61, 220, 151, 0.14)",
    borderWidth:       1,
    borderColor:       "rgba(61, 220, 151, 0.3)",
  },
  pbChipText: {
    fontSize:   10,
    fontFamily: theme.fonts.bodySemiBold,
  },
  badgesCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    marginBottom:    24,
    gap:             12,
  },
  badgesCardTop: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  badgesTitleRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  badgesCountRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           4,
  },
  badgesPreviewRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           12,
  },
  badgesProgressCol: {
    flex: 1,
    gap:  5,
  },
  progressTrack: {
    width:           "100%",
    height:          5,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  progressFill: {
    height:       "100%",
    borderRadius: 3,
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
