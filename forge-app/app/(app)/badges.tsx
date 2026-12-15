/**
 * Badges screen — displays all streak milestone badges in a 3-column grid.
 *
 * Route: app/(app)/badges.tsx
 * Open via: router.push("/(app)/badges")
 *
 * Earned badges appear first row-by-row in ascending milestone order,
 * followed by locked badges in ascending milestone order.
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
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Award, Sparkles } from "lucide-react-native";

import { theme } from "../../src/theme";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Badge } from "../../src/components/Badge";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorState } from "../../src/components/ErrorState";
import { Skeleton } from "../../src/components/Skeleton";
import { api, ApiError } from "../../src/api/client";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys } from "../../src/lib/queryClient";
import type { BadgesResponse } from "../../src/types/api";

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

export default function BadgesScreen() {
  const isRestoring = useIsRestoring();

  const badgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  const data = badgesQuery.data;
  const hasCachedData = data != null;
  const isInitialLoading =
    !hasCachedData && (isRestoring || badgesQuery.isFetching || !badgesQuery.isError);
  const showFullError =
    !hasCachedData && !isRestoring && badgesQuery.isError && !badgesQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  const allBadges = data?.badges ?? [];
  const earnedBadges = allBadges
    .filter((b) => b.earned)
    .sort((a, b) => a.milestone - b.milestone);
  const lockedBadges = allBadges
    .filter((b) => !b.earned)
    .sort((a, b) => a.milestone - b.milestone);
  const orderedBadges = [...earnedBadges, ...lockedBadges];

  const errorMsg =
    badgesQuery.error instanceof ApiError
      ? badgesQuery.error.message
      : "Could not load your badges.";

  const openDevPreview = () => {
    const previewTarget =
      allBadges.find((b) => b.milestone === 30) ??
      allBadges[0] ??
      { milestone: 30, tier: "silver" as const };
    router.push({
      pathname: "/(app)/milestone",
      params: {
        n:       String(previewTarget.milestone),
        tier:    previewTarget.tier,
        preview: "1",
      },
    });
  };

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && badgesQuery.isRefetching}
            onRefresh={() => void badgesQuery.refetch()}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Top header */}
        <View style={styles.topBar}>
          <Pressable style={styles.backBtn} onPress={() => router.back()} hitSlop={10}>
            <ArrowLeft size={20} color={theme.colors.text} strokeWidth={1.75} />
          </Pressable>
          <AppText variant="titleLg" style={styles.topTitle}>Badges</AppText>
          <View style={styles.backBtnPlaceholder} />
        </View>

        {hasCachedData && (
          <CacheStatusBanner
            isFetching={badgesQuery.isFetching}
            isError={badgesQuery.isError}
          />
        )}

        {showFullError ? (
          <ErrorState
            title="Couldn't load badges"
            message={errorMsg}
            retryLabel="Retry"
            onRetry={() => void badgesQuery.refetch()}
          />
        ) : isInitialLoading ? (
          <View style={styles.skeletonWrap}>
            <Skeleton width="100%" height={116} borderRadius={theme.radius.xl} />
            <View style={styles.grid}>
              {Array.from({ length: 9 }).map((_, i) => (
                <View key={i} style={styles.gridCell}>
                  <Skeleton width={82} height={92} borderRadius={20} />
                  <Skeleton width={58} height={12} borderRadius={6} style={{ marginTop: 8 }} />
                </View>
              ))}
            </View>
            {isSlowLoading && (
              <AppText variant="caption" color={theme.colors.textMuted} style={styles.wakingText}>
                {WAKING_MESSAGE}
              </AppText>
            )}
          </View>
        ) : orderedBadges.length === 0 ? (
          <EmptyState
            icon={<Award size={36} color={theme.colors.textMuted} strokeWidth={1.75} />}
            title="No badges yet"
            message="Keep checking in at the gym to unlock your first streak badge."
          />
        ) : (
          <>
            {/* Header summary card — Best streak in green */}
            <View style={styles.bestCard}>
              <LinearGradient
                colors={["rgba(61, 220, 151, 0.14)", theme.colors.surface]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl }]}
              />
              <View style={styles.bestRow}>
                <View>
                  <AppText variant="captionMedium" color={theme.colors.success}>
                    BEST STREAK
                  </AppText>
                  <View style={styles.bestNumberRow}>
                    <AppText variant="heading" style={styles.bestNumber}>
                      {data?.bestStreak ?? 0}
                    </AppText>
                    <AppText variant="bodyMedium" color={theme.colors.textMuted}>
                      {data?.bestStreak === 1 ? "day" : "days"}
                    </AppText>
                  </View>
                </View>

                <View style={styles.earnedPill}>
                  <Award size={15} color={theme.colors.text} strokeWidth={1.75} />
                  <AppText variant="captionMedium" color={theme.colors.text}>
                    {earnedBadges.length} of {allBadges.length} earned
                  </AppText>
                </View>
              </View>

              {data?.nextMilestone != null && data?.daysToNext != null ? (
                <AppText variant="caption" color={theme.colors.textMuted} style={styles.nextHint}>
                  Next badge: {data.nextMilestone}-day streak ({data.daysToNext}{" "}
                  {data.daysToNext === 1 ? "day" : "days"} to go)
                </AppText>
              ) : (
                <AppText variant="caption" color={theme.colors.textMuted} style={styles.nextHint}>
                  Every milestone unlocked. Legend.
                </AppText>
              )}
            </View>

            {/* 3-column badge grid (earned first in ascending order, then locked) */}
            <View style={styles.grid}>
              {orderedBadges.map((item) => (
                <View key={item.milestone} style={styles.gridCell}>
                  <Badge
                    milestone={item.milestone}
                    tier={item.tier}
                    earned={item.earned}
                    earnedDate={item.earnedDate}
                    currentStreak={data?.currentStreak ?? 0}
                    size={82}
                    showCaption
                  />
                </View>
              ))}
            </View>

            {/* Debug-only celebration preview (stripped in release builds) */}
            {__DEV__ && (
              <Pressable style={styles.devPreviewBtn} onPress={openDevPreview}>
                <Sparkles size={15} color={theme.colors.badgeSilver} strokeWidth={1.75} />
                <AppText variant="captionMedium" color={theme.colors.badgeSilver}>
                  DEV: Preview celebration
                </AppText>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.screenPadding,
    paddingTop:        12,
    paddingBottom:     36,
  },
  topBar: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    marginBottom:   20,
  },
  backBtn: {
    width:           40,
    height:          40,
    borderRadius:    20,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  backBtnPlaceholder: {
    width: 40,
  },
  topTitle: {
    fontFamily: theme.fonts.heading,
    fontSize:   20,
  },
  skeletonWrap: {
    gap: 20,
  },
  wakingText: {
    textAlign:  "center",
    lineHeight: 20,
    marginTop:  8,
  },
  bestCard: {
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     "rgba(61, 220, 151, 0.35)",
    backgroundColor: theme.colors.surface,
    padding:         20,
    overflow:        "hidden",
    marginBottom:    24,
    gap:             10,
  },
  bestRow: {
    flexDirection:  "row",
    alignItems:     "flex-start",
    justifyContent: "space-between",
    gap:            12,
  },
  bestNumberRow: {
    flexDirection: "row",
    alignItems:    "baseline",
    gap:           6,
    marginTop:     2,
  },
  bestNumber: {
    fontSize:           44,
    lineHeight:         48,
    color:              theme.colors.success,
    includeFontPadding: false,
    fontVariant:        ["tabular-nums"],
  },
  earnedPill: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               6,
    paddingHorizontal: 12,
    paddingVertical:   7,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
  },
  nextHint: {
    marginTop: 2,
  },
  grid: {
    flexDirection: "row",
    flexWrap:      "wrap",
    rowGap:        22,
  },
  gridCell: {
    width:      "33.3333%",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  devPreviewBtn: {
    marginTop:         28,
    alignSelf:         "center",
    flexDirection:     "row",
    alignItems:        "center",
    gap:               8,
    paddingVertical:   10,
    paddingHorizontal: 18,
    borderRadius:      theme.radius.full,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    backgroundColor:   theme.colors.surface,
  },
});
