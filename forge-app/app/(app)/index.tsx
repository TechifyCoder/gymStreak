/**
 * Home screen — restored StreakRing circle from commit 8d66f74 + calm 4-block layout.
 *
 * Blocks (top to bottom):
 *   1. Streak circle (StreakRing + "Best {n} days" in green + WeekStrip directly below)
 *   2. Check-in card / Study start card and daily progress
 *   3. Compact Badge row (latest earned or next badge -> opens Badges on same habit)
 *   4. Daily quote card
 * Bottom compact icon row preserves History, Stats, Free pass, Share, and Reminders.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router } from "expo-router";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { api, ApiError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { hasReadyOfflineToday, subscribeOfflineQueue } from "../../src/checkin/offlineQueue";
import { syncOfflineCheckins } from "../../src/checkin/offlineSync";
import { getBadgeInfo } from "../../src/badges/badgeCatalog";
import { HomeBadgeRow } from "../../src/badges/HomeBadgeRow";
import { pickHomeBadge, type EarnedBadgeRef } from "../../src/badges/pickHomeBadge";
import { AppText } from "../../src/components/AppText";
import { Avatar } from "../../src/components/Avatar";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { CheckinActionCard } from "../../src/components/CheckinActionCard";
import { DailyQuoteCard } from "../../src/components/DailyQuoteCard";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import { StreakRing } from "../../src/components/StreakRing";
import { StreakShareModal } from "../../src/components/StreakShareModal";
import { WeekStrip } from "../../src/components/WeekStrip";
import { FREE_PASS_EXPLANATION, freePassRemainingLine } from "../../src/copy/insights";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { initOrFindUnseenBadges } from "../../src/lib/badgeStorage";
import { queryKeys } from "../../src/lib/queryClient";
import { firstName, timeGreeting } from "../../src/lib/utils";
import { StudyHomeView } from "../../src/study/StudyHomeView";
import { theme } from "../../src/theme";
import type { BadgesResponse, GymSummary, TodayCheckinStatus } from "../../src/types/api";

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

export default function HomeScreen() {
  const { user } = useAuth();
  const isRestoring = useIsRestoring();
  const celebratedRef = useRef<string | null>(null);
  const [mode, setMode] = useState<"gym" | "study">("gym");
  const [studyRefreshToken, setStudyRefreshToken] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [offlineReadyToday, setOfflineReadyToday] = useState(false);

  useEffect(() => {
    const syncFlag = () => {
      void hasReadyOfflineToday().then(setOfflineReadyToday);
    };
    syncFlag();
    return subscribeOfflineQueue(syncFlag);
  }, []);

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

  // Preserve v1.2 silent initialization + unseen badge celebration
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
          habit:  "Gym",
          unseen: key,
        },
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id, badgesData, badgesQuery.isFetching, badgesQuery.isError]);

  const earnedGymBadges = useMemo<EarnedBadgeRef[]>(() => {
    return (badgesData?.badges ?? [])
      .filter((b) => b.earned)
      .map((b) => ({ milestone: b.milestone, earnedDate: b.earnedDate }));
  }, [badgesData]);

  const todayStatus: TodayCheckinStatus =
    summary?.todayStatus ?? (summary?.checkedInToday ? "completed" : "none");

  const handleRefresh = () => {
    if (mode === "study") {
      setStudyRefreshToken((n) => n + 1);
      return;
    }
    void syncOfflineCheckins();
    void summaryQuery.refetch();
    void badgesQuery.refetch();
  };

  const handleCheckin = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/(app)/checkin");
  };

  const handleSetLocation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/(app)/set-gym-location");
  };

  const handleGraceInfo = () => {
    if (!summary) return;
    const left = summary.graceRemainingThisMonth ?? 3;
    const allowance = summary.graceAllowance ?? 3;
    Alert.alert(
      "Free pass",
      `${FREE_PASS_EXPLANATION}\n\n${freePassRemainingLine(left, allowance)}`,
    );
  };

  const pickedGymBadge = useMemo(
    () => pickHomeBadge(earnedGymBadges, summary?.currentStreak ?? 0, "gym"),
    [earnedGymBadges, summary?.currentStreak],
  );
  const shareLatestBadge =
    pickedGymBadge.kind === "earned"
      ? {
          milestone: pickedGymBadge.milestone,
          name: getBadgeInfo("gym", pickedGymBadge.milestone).name,
        }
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
            refreshing={mode === "gym" && hasCachedData && summaryQuery.isRefetching}
            onRefresh={handleRefresh}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <AppText style={styles.smallText} color={theme.colors.textFaint}>
              {timeGreeting()}
            </AppText>
            <AppText style={styles.bodyTitle}>{firstName(user?.name)}</AppText>
          </View>
          <Avatar uri={user?.avatarUrl} name={user?.name} size={40} />
        </View>

        {/* Two-segment habit switch (Gym | Study) */}
        <View style={styles.segmentWrap}>
          {(["gym", "study"] as const).map((tab) => {
            const active = mode === tab;
            return (
              <Pressable
                key={tab}
                style={[styles.segmentBtn, active && styles.segmentActive]}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setMode(tab);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <AppText
                  style={styles.smallBold}
                  color={active ? theme.colors.text : theme.colors.textMuted}
                >
                  {tab === "gym" ? "Gym" : "Study"}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {mode === "study" ? (
          <StudyHomeView refreshToken={studyRefreshToken} />
        ) : (
          <View style={styles.blocks}>
            {hasCachedData && (
              <CacheStatusBanner
                isFetching={summaryQuery.isFetching}
                isError={summaryQuery.isError}
              />
            )}

            {showFullError && (
              <ErrorState
                title="Couldn't load data"
                message={errorMsg}
                retryLabel="Retry"
                onRetry={handleRefresh}
              />
            )}

            {isInitialLoading && (
              <View style={styles.skeletonWrap}>
                <Skeleton width={220} height={220} borderRadius={theme.radius.full} style={styles.ringSkelly} />
                <Skeleton width="100%" height={56} borderRadius={theme.radius.full} />
                <Skeleton width="100%" height={68} borderRadius={theme.radius.xl} />
                <Skeleton width="100%" height={52} borderRadius={theme.radius.xl} />
                {isSlowLoading && (
                  <AppText style={styles.smallText} color={theme.colors.textMuted}>
                    {WAKING_MESSAGE}
                  </AppText>
                )}
              </View>
            )}

            {summary && (
              <>
                {/* Block 1: Restored StreakRing circle (commit 8d66f74) + Best + WeekStrip */}
                <View style={styles.heroBlock}>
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

                  <AppText style={styles.bestLine} color={theme.colors.success}>
                    Best {summary.bestStreak} {summary.bestStreak === 1 ? "day" : "days"}
                  </AppText>
                  {offlineReadyToday && todayStatus !== "completed" && (
                    <AppText style={styles.smallText} color={theme.colors.textMuted}>
                      Streak updates when you are online.
                    </AppText>
                  )}

                  <View style={styles.weekWrap}>
                    <WeekStrip week={summary.week} />
                  </View>
                </View>

                <StreakShareModal
                  visible={shareOpen}
                  habit="gym"
                  streak={summary.currentStreak}
                  bestStreak={summary.bestStreak}
                  latestBadge={shareLatestBadge}
                  onClose={() => setShareOpen(false)}
                />

                {/* Block 2: Check-in card */}
                <CheckinActionCard
                  summary={summary}
                  todayStatus={todayStatus}
                  onStartPress={handleCheckin}
                  onSetLocation={handleSetLocation}
                />

                {/* Block 3: Compact badge row */}
                <HomeBadgeRow
                  habit="gym"
                  earnedList={earnedGymBadges}
                  streak={summary.currentStreak}
                />

                {/* Block 4: Daily quote card */}
                <DailyQuoteCard habit="gym" />

                {/* Quiet bottom icon row (all secondary tools preserved) */}
                <View style={styles.utilRow}>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/history")}
                    accessibilityRole="button"
                    accessibilityLabel="Open history calendar"
                  >
                    <Ionicons name="calendar-outline" size={20} color={theme.colors.textMuted} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/stats")}
                    accessibilityRole="button"
                    accessibilityLabel="Open stats"
                  >
                    <Ionicons name="stats-chart-outline" size={20} color={theme.colors.textMuted} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={handleGraceInfo}
                    accessibilityRole="button"
                    accessibilityLabel="View free pass details"
                  >
                    <Ionicons name="shield-outline" size={20} color={theme.colors.textMuted} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setShareOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Share streak card"
                  >
                    <Ionicons name="share-outline" size={20} color={theme.colors.textMuted} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/profile")}
                    accessibilityRole="button"
                    accessibilityLabel="Open reminders and settings in Profile"
                  >
                    <Ionicons name="notifications-outline" size={20} color={theme.colors.textMuted} />
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.spacing.lg, // 16px side padding
    paddingTop:        theme.spacing.md,
    paddingBottom:     theme.spacing.xxl,
  },
  header: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
    marginBottom:   theme.spacing.md,
  },
  bodyTitle: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
  },
  smallText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
  },
  smallBold: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  segmentWrap: {
    flexDirection:   "row",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.full,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         4,
    marginBottom:    theme.spacing.md,
    gap:             4,
  },
  segmentBtn: {
    flex:            1,
    minHeight:       44,
    justifyContent:  "center",
    borderRadius:    theme.radius.full,
    alignItems:      "center",
  },
  segmentActive: {
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
  },
  blocks: {
    gap: theme.spacing.md, // 12px gaps between blocks
  },
  skeletonWrap: {
    gap:        theme.spacing.md,
    alignItems: "center",
  },
  ringSkelly: {
    alignSelf: "center",
  },
  heroBlock: {
    alignItems:      "center",
    paddingVertical: theme.spacing.sm,
    gap:             theme.spacing.md,
  },
  bestLine: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  weekWrap: {
    width:     "100%",
    marginTop: theme.spacing.xs,
  },
  utilRow: {
    flexDirection:  "row",
    justifyContent: "center",
    gap:            theme.spacing.md,
    paddingTop:     theme.spacing.sm,
  },
  utilBtn: {
    width:           44,
    height:          44,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
});
