/**
 * Home screen — clean 4-block layout for Gym and Study (no extra clutter).
 *
 * Blocks (top to bottom):
 *   1. Streak hero (big number + flame + Best streak in green)
 *   2. Check-in card / Study start card
 *   3. Compact Badge row (latest earned or next milestone -> opens Badges on same habit)
 *   4. Week strip (7 day dots)
 * Bottom compact icon row preserves entry points for History, Stats, Grace, and Reminders.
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
import { BarChart3, Bell, Calendar, Flame, Share2, Shield } from "lucide-react-native";

import { api, ApiError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { getBadgeInfo } from "../../src/badges/badgeCatalog";
import { HomeBadgeRow } from "../../src/badges/HomeBadgeRow";
import { pickHomeBadge, type EarnedBadgeRef } from "../../src/badges/pickHomeBadge";
import { AppText } from "../../src/components/AppText";
import { Avatar } from "../../src/components/Avatar";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { CheckinActionCard } from "../../src/components/CheckinActionCard";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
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
                <Skeleton width="100%" height={148} borderRadius={theme.radius.xl} />
                <Skeleton width="100%" height={56} borderRadius={theme.radius.lg} />
                <Skeleton width="100%" height={70} borderRadius={theme.radius.xl} />
                <Skeleton width="100%" height={68} borderRadius={theme.radius.xl} />
                {isSlowLoading && (
                  <AppText style={styles.smallText} color={theme.colors.textMuted}>
                    {WAKING_MESSAGE}
                  </AppText>
                )}
              </View>
            )}

            {summary && (
              <>
                {/* Block 1: Streak hero */}
                <View style={styles.heroCard}>
                  <Pressable
                    style={styles.shareBtn}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setShareOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Share streak card"
                  >
                    <Share2 size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
                  </Pressable>
                  <View style={styles.streakRow}>
                    <Flame size={34} color={theme.colors.accent} strokeWidth={1.75} />
                    <AppText style={styles.streakNum}>
                      {String(summary.currentStreak)}
                    </AppText>
                  </View>
                  <AppText style={styles.smallText} color={theme.colors.textMuted}>
                    day streak
                  </AppText>
                  <AppText style={styles.smallBold} color={theme.colors.success}>
                    Best streak {summary.bestStreak}
                  </AppText>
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

                {/* Block 4: Week strip */}
                <View style={styles.weekCard}>
                  <WeekStrip week={summary.week} />
                </View>

                {/* Bottom utility icon row (moved out of main flow; features preserved) */}
                <View style={styles.utilRow}>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/history")}
                    accessibilityRole="button"
                    accessibilityLabel="Open history calendar"
                  >
                    <Calendar size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/stats")}
                    accessibilityRole="button"
                    accessibilityLabel="Open stats"
                  >
                    <BarChart3 size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={handleGraceInfo}
                    accessibilityRole="button"
                    accessibilityLabel="View grace days"
                  >
                    <Shield size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
                  </Pressable>
                  <Pressable
                    style={styles.utilBtn}
                    onPress={() => router.push("/(app)/profile")}
                    accessibilityRole="button"
                    accessibilityLabel="Open reminder settings in Profile"
                  >
                    <Bell size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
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
    paddingVertical: 10,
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
    gap: theme.spacing.md,
  },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    paddingVertical: 28,
    paddingHorizontal: theme.spacing.lg,
    alignItems:      "center",
    gap:             6,
  },
  shareBtn: {
    position:        "absolute",
    top:             12,
    right:           12,
    width:           38,
    height:          38,
    borderRadius:    19,
    alignItems:      "center",
    justifyContent:  "center",
  },
  streakRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  streakNum: {
    fontFamily:         theme.fonts.heading,
    fontSize:           theme.fontSize.hero,
    lineHeight:         theme.fontSize.hero + 4,
    color:              theme.colors.text,
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  weekCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         14,
  },
  utilRow: {
    flexDirection:  "row",
    justifyContent: "center",
    gap:            theme.spacing.md,
    paddingTop:     4,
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
