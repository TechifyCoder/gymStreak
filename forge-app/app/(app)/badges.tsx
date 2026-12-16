/**
 * Badges screen — displays all 13 milestones per habit (Gym | Study) using BadgeMedal.
 *
 * Route: app/(app)/badges.tsx?habit=gym|study
 * Order: earned first in time order, then next, then locked.
 * Tap any badge to open a detail sheet.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { ArrowLeft, Sparkles, X } from "lucide-react-native";

import { api } from "../../src/api/client";
import {
  BADGE_MILESTONES,
  getBadgeInfo,
  TIER_COLORS,
  type BadgeHabit,
} from "../../src/badges/badgeCatalog";
import {
  BadgeMedal,
  formatBadgeDate,
  type BadgeMedalState,
} from "../../src/badges/BadgeMedal";
import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import { badgesEarnedLine } from "../../src/copy/insights";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys } from "../../src/lib/queryClient";
import { useStudySummary } from "../../src/study/useStudySummary";
import { theme } from "../../src/theme";
import type { BadgesResponse } from "../../src/types/api";

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

interface DisplayBadgeItem {
  milestone:  number;
  state:      BadgeMedalState;
  earnedDate: string | null;
}

export default function BadgesScreen() {
  const params = useLocalSearchParams<{ habit?: string }>();
  const initialHabit: BadgeHabit = params.habit === "study" ? "study" : "gym";
  const [habit, setHabit] = useState<BadgeHabit>(initialHabit);
  const [selected, setSelected] = useState<DisplayBadgeItem | null>(null);

  useEffect(() => {
    if (params.habit === "study" || params.habit === "gym") {
      setHabit(params.habit);
    }
  }, [params.habit]);

  const isRestoring = useIsRestoring();

  const gymBadgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  const studySummaryQuery = useStudySummary();

  const activeQuery = habit === "gym" ? gymBadgesQuery : studySummaryQuery;
  const hasCachedData = activeQuery.data != null;
  const isInitialLoading =
    !hasCachedData && (isRestoring || activeQuery.isFetching || !activeQuery.isError);
  const showFullError =
    !hasCachedData && !isRestoring && activeQuery.isError && !activeQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  const currentStreak =
    habit === "gym"
      ? (gymBadgesQuery.data?.currentStreak ?? 0)
      : (studySummaryQuery.data?.currentStreak ?? 0);

  const bestStreak =
    habit === "gym"
      ? (gymBadgesQuery.data?.bestStreak ?? 0)
      : (studySummaryQuery.data?.bestStreak ?? 0);

  // Build ordered list: earned first in time order, then next, then locked
  const orderedBadges = useMemo<DisplayBadgeItem[]>(() => {
    const earnedMap = new Map<number, string | null>();
    if (habit === "gym") {
      for (const b of gymBadgesQuery.data?.badges ?? []) {
        if (b.earned) earnedMap.set(b.milestone, b.earnedDate);
      }
    } else {
      // Study has no dedicated GET /study/badges endpoint yet; derive earned state from bestStreak
      for (const m of BADGE_MILESTONES) {
        if (m <= bestStreak) earnedMap.set(m, null);
      }
    }

    const earnedItems: DisplayBadgeItem[] = [...earnedMap.entries()]
      .sort(([mA, dA], [mB, dB]) => {
        if (dA && dB && dA !== dB) return dA.localeCompare(dB);
        return mA - mB;
      })
      .map(([milestone, earnedDate]) => ({
        milestone,
        state: "earned" as const,
        earnedDate,
      }));

    const unearnedMilestones = BADGE_MILESTONES.filter((m) => !earnedMap.has(m));
    const nextMilestone =
      unearnedMilestones.find((m) => m > currentStreak) ?? unearnedMilestones[0] ?? null;

    const restItems: DisplayBadgeItem[] = unearnedMilestones.map((m) => ({
      milestone: m,
      state: m === nextMilestone ? "next" : "locked",
      earnedDate: null,
    }));

    return [...earnedItems, ...restItems];
  }, [habit, gymBadgesQuery.data, bestStreak, currentStreak]);

  const earnedCount = orderedBadges.filter((b) => b.state === "earned").length;

  const openDevPreview = () => {
    router.push({
      pathname: "/(app)/milestone",
      params: {
        n:       "30",
        habit:   habit === "study" ? "Study" : "Gym",
        preview: "1",
      },
    });
  };

  const selectedInfo = selected ? getBadgeInfo(habit, selected.milestone) : null;
  const selectedDate = selected ? formatBadgeDate(selected.earnedDate) : null;

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && activeQuery.isRefetching}
            onRefresh={() => void activeQuery.refetch()}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ArrowLeft size={20} color={theme.colors.text} strokeWidth={1.75} />
          </Pressable>
          <AppText variant="titleLg" style={styles.topTitle}>
            Badges
          </AppText>
          <View style={styles.backBtnPlaceholder} />
        </View>

        {/* Habit switch: Gym | Study */}
        <View style={styles.segmentWrap}>
          {(["gym", "study"] as const).map((h) => {
            const active = habit === h;
            return (
              <Pressable
                key={h}
                style={[styles.segmentBtn, active && styles.segmentActive]}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelected(null);
                  setHabit(h);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <AppText
                  variant="captionMedium"
                  color={active ? theme.colors.text : theme.colors.textMuted}
                >
                  {h === "gym" ? "Gym" : "Study"}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {hasCachedData && (
          <CacheStatusBanner
            isFetching={activeQuery.isFetching}
            isError={activeQuery.isError}
          />
        )}

        {showFullError ? (
          <ErrorState
            title="Couldn't load badges"
            message="Could not load badges. Please try again."
            retryLabel="Retry"
            onRetry={() => void activeQuery.refetch()}
          />
        ) : isInitialLoading ? (
          <View style={styles.skeletonWrap}>
            <Skeleton width="45%" height={18} borderRadius={9} style={styles.alignCenter} />
            <View style={styles.grid}>
              {Array.from({ length: 9 }).map((_, i) => (
                <View key={i} style={styles.gridCell}>
                  <Skeleton width={72} height={72} borderRadius={36} />
                  <Skeleton width={64} height={12} borderRadius={6} style={{ marginTop: 8 }} />
                </View>
              ))}
            </View>
            {isSlowLoading && (
              <AppText variant="caption" color={theme.colors.textMuted} style={styles.wakingText}>
                {WAKING_MESSAGE}
              </AppText>
            )}
          </View>
        ) : (
          <>
            {/* Header count line */}
            <AppText variant="bodyMedium" color={theme.colors.textMuted} style={styles.countLine}>
              {badgesEarnedLine(earnedCount, BADGE_MILESTONES.length)}
            </AppText>

            {/* 3-column grid */}
            <View style={styles.grid}>
              {orderedBadges.map((item) => (
                <Pressable
                  key={`${habit}-${item.milestone}`}
                  style={styles.gridCell}
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelected(item);
                  }}
                >
                  <BadgeMedal
                    habit={habit}
                    milestone={item.milestone}
                    state={item.state}
                    earnedAt={item.earnedDate}
                    currentStreak={currentStreak}
                    size="md"
                    showLabel
                  />
                </Pressable>
              ))}
            </View>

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

      {/* Badge detail bottom sheet */}
      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} />
          <View style={styles.sheet}>
            <Pressable
              style={styles.sheetClose}
              onPress={() => setSelected(null)}
              accessibilityRole="button"
              accessibilityLabel="Close badge details"
            >
              <X size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
            </Pressable>

            {selected && selectedInfo && (
              <>
                <BadgeMedal
                  habit={habit}
                  milestone={selected.milestone}
                  state={selected.state}
                  earnedAt={selected.earnedDate}
                  currentStreak={currentStreak}
                  size="lg"
                  showLabel={false}
                />
                <AppText
                  variant="titleLg"
                  color={
                    selected.state === "locked"
                      ? theme.colors.textMuted
                      : TIER_COLORS[selectedInfo.tier].color
                  }
                  style={styles.sheetName}
                >
                  {selectedInfo.name}
                </AppText>
                <AppText variant="body" color={theme.colors.textMuted} style={styles.sheetSub}>
                  {selected.state === "earned"
                    ? selectedDate
                      ? `Earned on ${selectedDate}`
                      : "Earned"
                    : `Reach a ${selected.milestone}-day streak to unlock`}
                </AppText>
              </>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.spacing.lg,
    paddingTop:        12,
    paddingBottom:     36,
  },
  topBar: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    marginBottom:   16,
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
  segmentWrap: {
    flexDirection:   "row",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.full,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         4,
    marginBottom:    16,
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
  countLine: {
    textAlign:    "center",
    marginBottom: 20,
    fontVariant:  ["tabular-nums"],
  },
  skeletonWrap: {
    gap: 20,
  },
  alignCenter: {
    alignSelf: "center",
  },
  wakingText: {
    textAlign:  "center",
    lineHeight: 20,
  },
  grid: {
    flexDirection: "row",
    flexWrap:      "wrap",
    rowGap:        22,
  },
  gridCell: {
    width:             "33.3333%",
    alignItems:        "center",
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
  sheetBackdrop: {
    flex:            1,
    justifyContent:  "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.72)",
  },
  sheet: {
    backgroundColor:      theme.colors.surface,
    borderTopLeftRadius:  theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth:          1,
    borderBottomWidth:    0,
    borderColor:          theme.colors.border,
    paddingHorizontal:    theme.screenPadding,
    paddingTop:           28,
    paddingBottom:        40,
    alignItems:           "center",
    gap:                  12,
  },
  sheetClose: {
    position:        "absolute",
    top:             16,
    right:           16,
    width:           36,
    height:          36,
    alignItems:      "center",
    justifyContent:  "center",
  },
  sheetName: {
    textAlign: "center",
    marginTop: 6,
  },
  sheetSub: {
    textAlign: "center",
  },
});
