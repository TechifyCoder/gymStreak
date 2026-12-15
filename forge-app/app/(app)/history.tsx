/**
 * History calendar screen — powered by GET /api/v1/habits/gym/history?month=YYYY-MM.
 *
 * Route: app/(app)/history.tsx
 * Features:
 * - Prev / next buttons + left/right swipe (disabled at firstMonth / currentMonth)
 * - 150ms fade transition on month change + background prefetch of previous month
 * - 7-column Monday-first rounded-square grid with non-color cues (icon/shape)
 * - Minimal bottom sheet on day tap (date + status in Asia/Kolkata only)
 * - Legend, monthly stats (Done, Grace, Missed, Best run), skeleton/empty/error states
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Shield,
  X,
} from "lucide-react-native";

import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { Screen } from "../../src/components/Screen";
import { Skeleton } from "../../src/components/Skeleton";
import {
  PAST_MONTH_STALE_MS,
  currentMonthIST,
  fetchMonthHistory,
  shiftMonth,
  todayDateIST,
  useMonthHistory,
} from "../../src/hooks/useMonthHistory";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys } from "../../src/lib/queryClient";
import { theme } from "../../src/theme";
import type { HistoryDay, HistoryDayStatus } from "../../src/types/api";

const WEEKDAY_HEADERS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const IST_TIMEZONE = "Asia/Kolkata";
const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

function formatMonthTitle(month: string): string {
  const [yStr, mStr] = month.split("-");
  const idx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${MONTH_NAMES[idx]} ${yStr}`;
}

function leadingPadding(month: string): number {
  const [yStr, mStr] = month.split("-");
  const firstWd = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1)).getUTCDay();
  // Monday-first column offset: Mon=0 .. Sun=6
  return firstWd === 0 ? 6 : firstWd - 1;
}

function formatDaySheetDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    weekday:  "short",
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

function formatA11yDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day:      "numeric",
    month:    "long",
  }).format(dt);
}

function formatTimeIST(iso: string): string {
  const dt = new Date(iso);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIMEZONE,
    hour:     "numeric",
    minute:   "2-digit",
    hour12:   true,
  }).format(dt);
}

function statusTextForSheet(day: HistoryDay, isTodayPending: boolean): string {
  switch (day.status) {
    case "done":
      return day.checkedInAt
        ? `Checked in at ${formatTimeIST(day.checkedInAt)}`
        : "Checked in";
    case "grace":
      return "Grace day used";
    case "missed":
      return "Missed - streak reset";
    case "rest":
      return "Rest day";
    case "none":
      return isTodayPending ? "Pending check-in" : "No record";
  }
}

function statusA11yLabel(day: HistoryDay, isToday: boolean, isTodayPending: boolean): string {
  const labelDate = formatA11yDate(day.date);
  if (isToday && isTodayPending) return `${labelDate}, today, pending check-in`;
  switch (day.status) {
    case "done":
      return isToday ? `${labelDate}, today, checked in` : `${labelDate}, checked in`;
    case "grace":
      return `${labelDate}, grace day used`;
    case "missed":
      return `${labelDate}, missed`;
    case "rest":
      return isToday ? `${labelDate}, today, rest day` : `${labelDate}, rest day`;
    case "none":
      return isToday ? `${labelDate}, today` : `${labelDate}, no record`;
  }
}

export default function HistoryScreen() {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const initialMonth = useMemo(() => currentMonthIST(), []);
  const todayIST = useMemo(() => todayDateIST(), []);

  const [month, setMonth] = useState<string>(initialMonth);
  const [selectedDay, setSelectedDay] = useState<HistoryDay | null>(null);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const historyQuery = useMonthHistory(month);
  const data = historyQuery.data;

  const firstMonth = data?.firstMonth ?? null;
  const currentMonth = data?.currentMonth ?? initialMonth;
  const canGoPrev = firstMonth !== null && month > firstMonth;
  const canGoNext = month < currentMonth;

  const hasCachedData = data != null;
  const isInitialLoading =
    !hasCachedData && (isRestoring || historyQuery.isFetching || !historyQuery.isError);
  const showFullError =
    !hasCachedData && !isRestoring && historyQuery.isError && !historyQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  // Fade transition on month change (150ms)
  useEffect(() => {
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue:         1,
      duration:        150,
      useNativeDriver: true,
    }).start();
  }, [month, fadeAnim]);

  // Prefetch previous month in the background once bounds are known
  const prefetchedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!firstMonth) return;
    const prev = shiftMonth(month, -1);
    if (prev < firstMonth || prefetchedRef.current.has(prev)) return;
    prefetchedRef.current.add(prev);
    void queryClient.prefetchQuery({
      queryKey:  queryKeys.history(prev),
      queryFn:   () => fetchMonthHistory(prev),
      staleTime: PAST_MONTH_STALE_MS,
    });
  }, [month, firstMonth, queryClient]);

  const goPrev = useCallback(() => {
    if (!canGoPrev) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedDay(null);
    setMonth((m) => shiftMonth(m, -1));
  }, [canGoPrev]);

  const goNext = useCallback(() => {
    if (!canGoNext) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedDay(null);
    setMonth((m) => shiftMonth(m, 1));
  }, [canGoNext]);

  const goPrevRef = useRef(goPrev);
  const goNextRef = useRef(goNext);
  goPrevRef.current = goPrev;
  goNextRef.current = goNext;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > Math.abs(gesture.dy) && Math.abs(gesture.dx) > 14,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dx < -45) goNextRef.current();
          else if (gesture.dx > 45) goPrevRef.current();
        },
      }),
    [],
  );

  const days = data?.days ?? [];
  const padCount = leadingPadding(month);
  const isEmptyMonth =
    data != null &&
    data.stats.done === 0 &&
    data.stats.grace === 0 &&
    data.stats.missed === 0;

  const handleDayPress = (day: HistoryDay) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedDay(day);
  };

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={hasCachedData && historyQuery.isRefetching}
            onRefresh={() => void historyQuery.refetch()}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Header: Month + Year with Prev / Next */}
        <View style={styles.header}>
          <Pressable
            onPress={goPrev}
            disabled={!canGoPrev}
            style={[styles.navBtn, !canGoPrev && styles.navBtnDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            accessibilityState={{ disabled: !canGoPrev }}
          >
            <ChevronLeft
              size={22}
              color={canGoPrev ? theme.colors.text : theme.colors.textFaint}
              strokeWidth={1.75}
            />
          </Pressable>

          <AppText variant="titleLg" style={styles.monthTitle}>
            {formatMonthTitle(month)}
          </AppText>

          <Pressable
            onPress={goNext}
            disabled={!canGoNext}
            style={[styles.navBtn, !canGoNext && styles.navBtnDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: !canGoNext }}
          >
            <ChevronRight
              size={22}
              color={canGoNext ? theme.colors.text : theme.colors.textFaint}
              strokeWidth={1.75}
            />
          </Pressable>
        </View>

        {hasCachedData && (
          <CacheStatusBanner
            isFetching={historyQuery.isFetching}
            isError={historyQuery.isError}
          />
        )}

        {showFullError ? (
          <ErrorState
            title="Couldn't load history"
            message="Could not load history. Please try again."
            retryLabel="Retry"
            onRetry={() => void historyQuery.refetch()}
          />
        ) : (
          <Animated.View style={{ opacity: fadeAnim }} {...panResponder.panHandlers}>
            {/* Weekday row (Monday first) */}
            <View style={styles.grid}>
              {WEEKDAY_HEADERS.map((label, idx) => (
                <View key={idx} style={styles.headerCell}>
                  <AppText variant="caption" color={theme.colors.textFaint} style={styles.weekdayText}>
                    {label}
                  </AppText>
                </View>
              ))}

              {/* Calendar cells */}
              {isInitialLoading
                ? Array.from({ length: 35 }).map((_, i) => (
                    <View key={i} style={styles.cellWrap}>
                      <Skeleton width={44} height={48} borderRadius={theme.radius.md} />
                    </View>
                  ))
                : [
                    ...Array.from({ length: padCount }).map((_, idx) => (
                      <View key={`pad-${idx}`} style={styles.cellWrap} />
                    )),
                    ...days.map((day) => {
                      const isToday = day.date === todayIST;
                      const isTodayPending = isToday && Boolean(data?.todayPending);
                      const dayNum = String(Number(day.date.slice(-2)));
                      return (
                        <View key={day.date} style={styles.cellWrap}>
                          <Pressable
                            style={[
                              styles.cell,
                              getCellStyle(day.status),
                              isToday && styles.todayRing,
                            ]}
                            onPress={() => handleDayPress(day)}
                            accessibilityRole="button"
                            accessibilityLabel={statusA11yLabel(day, isToday, isTodayPending)}
                          >
                            <AppText
                              variant="captionMedium"
                              style={[
                                styles.cellNumber,
                                { color: getDayNumberColor(day.status, isToday) },
                              ]}
                            >
                              {dayNum}
                            </AppText>
                            <View style={styles.cueSlot}>
                              {renderStatusCue(day.status, isTodayPending)}
                            </View>
                          </Pressable>
                        </View>
                      );
                    }),
                  ]}
            </View>

            {isInitialLoading && isSlowLoading && (
              <AppText variant="caption" color={theme.colors.textMuted} style={styles.wakingText}>
                {WAKING_MESSAGE}
              </AppText>
            )}

            {isEmptyMonth && !isInitialLoading && (
              <AppText variant="body" color={theme.colors.textMuted} style={styles.emptyText}>
                No data for this month yet
              </AppText>
            )}

            {/* Legend row (4 items, color + non-color cue) */}
            <View style={styles.legend}>
              <LegendItem
                bg={theme.colors.success}
                border={theme.colors.success}
                label="Done"
                icon={<Check size={10} color={theme.colors.background} strokeWidth={2.5} />}
              />
              <LegendItem
                bg={theme.colors.graceSoft}
                border={theme.colors.grace}
                label="Grace"
                icon={<Shield size={10} color={theme.colors.grace} strokeWidth={1.75} />}
              />
              <LegendItem
                bg={theme.colors.missedSoft}
                border={theme.colors.missedLine}
                label="Missed"
                icon={<X size={10} color={theme.colors.missed} strokeWidth={2.25} />}
              />
              <LegendItem
                bg={theme.colors.surfaceRaised}
                border={theme.colors.border}
                label="Rest"
                icon={<Minus size={10} color={theme.colors.textMuted} strokeWidth={2.25} />}
              />
            </View>

            {/* Monthly stats row */}
            {data && (
              <View style={styles.statsRow}>
                <MiniStat label="Done" value={data.stats.done} color={theme.colors.success} />
                <MiniStat label="Grace" value={data.stats.grace} color={theme.colors.grace} />
                <MiniStat label="Missed" value={data.stats.missed} color={theme.colors.missed} />
                <MiniStat label="Best run" value={data.stats.bestRunInMonth} color={theme.colors.text} />
              </View>
            )}
          </Animated.View>
        )}
      </ScrollView>

      {/* Minimal day-detail bottom sheet */}
      <Modal
        visible={selectedDay !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedDay(null)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedDay(null)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            {selectedDay && (
              <>
                <AppText variant="title" style={styles.sheetDate}>
                  {formatDaySheetDate(selectedDay.date)}
                </AppText>
                <AppText variant="body" color={theme.colors.textMuted} style={styles.sheetStatus}>
                  {statusTextForSheet(
                    selectedDay,
                    selectedDay.date === todayIST && Boolean(data?.todayPending),
                  )}
                </AppText>
              </>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function renderStatusCue(status: HistoryDayStatus, isTodayPending: boolean): React.ReactNode {
  if (isTodayPending) {
    return <View style={styles.pendingDot} />;
  }
  switch (status) {
    case "done":
      return <Check size={12} color={theme.colors.background} strokeWidth={2.6} />;
    case "grace":
      return <Shield size={11} color={theme.colors.grace} strokeWidth={1.75} />;
    case "missed":
      return <X size={11} color={theme.colors.missed} strokeWidth={2.25} />;
    case "rest":
      return <Minus size={11} color={theme.colors.textMuted} strokeWidth={2.25} />;
    case "none":
      return null;
  }
}

function getCellStyle(status: HistoryDayStatus): object {
  switch (status) {
    case "done":
      return {
        backgroundColor: theme.colors.success,
        borderColor:     theme.colors.success,
      };
    case "grace":
      return {
        backgroundColor: theme.colors.graceSoft,
        borderColor:     theme.colors.grace,
      };
    case "missed":
      return {
        backgroundColor: theme.colors.missedSoft,
        borderColor:     theme.colors.missedLine,
      };
    case "rest":
      return {
        backgroundColor: theme.colors.surfaceRaised,
        borderColor:     theme.colors.border,
      };
    case "none":
      return {
        backgroundColor: "transparent",
        borderColor:     "transparent",
      };
  }
}

function getDayNumberColor(status: HistoryDayStatus, isToday: boolean): string {
  if (status === "done") return theme.colors.background;
  if (status === "grace") return theme.colors.grace;
  if (status === "missed") return theme.colors.missed;
  if (status === "rest") return theme.colors.textMuted;
  return isToday ? theme.colors.text : theme.colors.textFaint;
}

function LegendItem({
  bg,
  border,
  label,
  icon,
}: {
  bg:     string;
  border: string;
  label:  string;
  icon:   React.ReactNode;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendIcon, { backgroundColor: bg, borderColor: border }]}>
        {icon}
      </View>
      <AppText variant="caption" color={theme.colors.textMuted}>
        {label}
      </AppText>
    </View>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.statCard}>
      <AppText variant="titleLg" style={[styles.statValue, { color }]}>
        {String(value)}
      </AppText>
      <AppText variant="caption" color={theme.colors.textFaint} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.screenPadding,
    paddingTop:        12,
    paddingBottom:     32,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    marginBottom:   16,
  },
  navBtn: {
    width:           44,
    height:          44,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  monthTitle: {
    fontFamily: theme.fonts.heading,
    fontSize:   18,
    color:      theme.colors.text,
  },
  grid: {
    flexDirection: "row",
    flexWrap:      "wrap",
  },
  headerCell: {
    width:          `${100 / 7}%`,
    alignItems:     "center",
    paddingBottom:  8,
  },
  weekdayText: {
    fontFamily:    theme.fonts.bodySemiBold,
    fontSize:      11,
    letterSpacing: 0.5,
  },
  cellWrap: {
    width:             `${100 / 7}%`,
    padding:           2,
    alignItems:        "center",
    justifyContent:    "center",
  },
  cell: {
    width:          "100%",
    minHeight:      48,
    borderRadius:   theme.radius.md,
    borderWidth:    1,
    alignItems:     "center",
    justifyContent: "center",
    paddingVertical: 4,
    gap:            2,
  },
  todayRing: {
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  cellNumber: {
    fontSize:           12,
    lineHeight:         14,
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  cueSlot: {
    height:         12,
    alignItems:     "center",
    justifyContent: "center",
  },
  pendingDot: {
    width:           6,
    height:          6,
    borderRadius:    3,
    backgroundColor: theme.colors.accent,
  },
  wakingText: {
    marginTop:         16,
    textAlign:         "center",
    lineHeight:        20,
    paddingHorizontal: 12,
  },
  emptyText: {
    marginTop: 18,
    textAlign: "center",
  },
  legend: {
    flexDirection:  "row",
    flexWrap:       "wrap",
    justifyContent: "space-between",
    marginTop:      20,
    paddingHorizontal: 4,
    gap:            12,
  },
  legendItem: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           6,
  },
  legendIcon: {
    width:          18,
    height:         18,
    borderRadius:   6,
    borderWidth:    1,
    alignItems:     "center",
    justifyContent: "center",
  },
  statsRow: {
    flexDirection: "row",
    gap:           8,
    marginTop:     20,
  },
  statCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.lg,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems:      "center",
    gap:             4,
  },
  statValue: {
    fontFamily:  theme.fonts.heading,
    fontSize:    20,
    fontVariant: ["tabular-nums"],
  },
  sheetBackdrop: {
    flex:            1,
    justifyContent:  "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  sheet: {
    backgroundColor:      theme.colors.surface,
    borderTopLeftRadius:  theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth:          1,
    borderBottomWidth:    0,
    borderColor:          theme.colors.border,
    paddingHorizontal:    theme.screenPadding,
    paddingTop:           12,
    paddingBottom:        36,
    alignItems:           "center",
    gap:                  8,
  },
  sheetHandle: {
    width:           40,
    height:          4,
    borderRadius:    2,
    backgroundColor: theme.colors.border,
    marginBottom:    8,
  },
  sheetDate: {
    textAlign: "center",
  },
  sheetStatus: {
    textAlign: "center",
  },
});
