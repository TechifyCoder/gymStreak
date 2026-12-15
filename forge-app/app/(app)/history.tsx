import React, { useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Moon, Shield, X } from "lucide-react-native";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";

import { theme } from "../../src/theme";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { ErrorState } from "../../src/components/ErrorState";
import { Skeleton } from "../../src/components/Skeleton";
import { api, ApiError } from "../../src/api/client";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys } from "../../src/lib/queryClient";
import { getCheckinPhoto } from "../../src/lib/checkinStorage";
import type { GymSummary } from "../../src/types/api";

// ─── Types ────────────────────────────────────────────────────────────────────

interface CheckinRecord {
  id:          string;
  checkinDate: string;
  checkedAt:   string;
  distanceM:   number | null;
}

type DayStatus = "done" | "missed" | "grace" | "rest" | "future";

interface CalendarDay {
  date:    string | null; // null = padding
  status:  DayStatus;
  checkin: CheckinRecord | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const DAY_LABELS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const OFF_WEEKDAYS = new Set([0]); // Sunday

const WAKING_MESSAGE =
  "Waking up the server. The first open after a break can take up to a minute.";

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function monthRange(year: number, month: number): { from: string; to: string } {
  const from = `${year}-${String(month).padStart(2,"0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const to   = `${year}-${String(month).padStart(2,"0")}-${String(lastDay).padStart(2,"0")}`;
  return { from, to };
}

function buildCalendar(
  year: number,
  month: number,
  checkins: CheckinRecord[],
  forgivenDates: string[],
): CalendarDay[] {
  const checkinMap = new Map(checkins.map((c) => [c.checkinDate, c]));
  const forgivenSet = new Set(forgivenDates);
  const today = todayDateStr();
  const { from } = monthRange(year, month);
  const firstWd = new Date(from + "T00:00:00Z").getUTCDay(); // 0=Sun
  // Pad so Monday is first column: Mon=0…Sun=6
  const pad = firstWd === 0 ? 6 : firstWd - 1;

  const days: CalendarDay[] = [];
  for (let i = 0; i < pad; i++) days.push({ date: null, status: "future", checkin: null });

  const totalDays = new Date(year, month, 0).getDate();
  for (let d = 1; d <= totalDays; d++) {
    const dateStr = `${year}-${String(month).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    const jsWd = new Date(dateStr + "T00:00:00Z").getUTCDay();
    const isOff = OFF_WEEKDAYS.has(jsWd);
    const isFuture = dateStr > today;
    const checkin = checkinMap.get(dateStr) ?? null;

    let status: DayStatus;
    if (isFuture)                     status = "future";
    else if (isOff)                   status = "rest";
    else if (checkin)                 status = "done";
    else if (forgivenSet.has(dateStr)) status = "grace";
    else                              status = "missed";

    days.push({ date: dateStr, status, checkin });
  }

  return days;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function HistoryScreen() {
  const now = new Date();
  const isRestoring = useIsRestoring();
  const [year,     setYear]     = useState(now.getFullYear());
  const [month,    setMonth]    = useState(now.getMonth() + 1); // 1-indexed
  const [selected, setSelected] = useState<{ record: CheckinRecord; photoUri: string | null } | null>(null);

  const { from, to } = monthRange(year, month);

  const checkinsQuery = useQuery({
    queryKey: queryKeys.checkins(from, to),
    queryFn:  () =>
      api.get<{ checkins: CheckinRecord[] }>(
        `/api/v1/checkins?from=${from}&to=${to}`,
      ),
  });

  // Reuse cached summary for forgiven dates (gracefully empty on old cached data)
  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });
  const forgivenDates = summaryQuery.data?.forgivenDates ?? [];

  const hasCachedData = checkinsQuery.data != null;
  const checkins = checkinsQuery.data?.checkins ?? [];
  const isInitialLoading =
    !hasCachedData && (isRestoring || checkinsQuery.isFetching || !checkinsQuery.isError);
  const showFullError =
    !hasCachedData && !isRestoring && checkinsQuery.isError && !checkinsQuery.isFetching;
  const isSlowLoading = useSlowLoading(isInitialLoading, 5_000);

  const prevMonth = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (month === 1) { setYear(y => y - 1); setMonth(12); }
    else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (month === 12) { setYear(y => y + 1); setMonth(1); }
    else setMonth(m => m + 1);
  };

  const handleDayPress = async (day: CalendarDay) => {
    if (!day.checkin || !day.date) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const photoPath = await getCheckinPhoto(day.date);
    // Verify file exists
    let resolvedPath: string | null = null;
    if (photoPath) {
      try {
        const info = await FileSystem.getInfoAsync(photoPath);
        if (info.exists) resolvedPath = photoPath;
      } catch {}
    }
    setSelected({ record: day.checkin, photoUri: resolvedPath });
  };

  const calendar = buildCalendar(year, month, checkins, forgivenDates);
  const errorMsg =
    checkinsQuery.error instanceof ApiError
      ? checkinsQuery.error.message
      : "Could not load your history.";

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {/* Header */}
        <AppText variant="heading" style={styles.title}>History</AppText>

        {/* Subtle cache status banner (only when cached data exists) */}
        {hasCachedData && (
          <CacheStatusBanner
            isFetching={checkinsQuery.isFetching}
            isError={checkinsQuery.isError}
          />
        )}

        {/* Month navigator */}
        <View style={styles.monthNav}>
          <Pressable onPress={prevMonth} style={styles.navBtn} hitSlop={12}>
            <ChevronLeft size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
          </Pressable>
          <AppText variant="bodySemiBold" style={styles.monthLabel}>
            {MONTH_NAMES[month - 1]} {year}
          </AppText>
          <Pressable onPress={nextMonth} style={styles.navBtn} hitSlop={12}>
            <ChevronRight size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
          </Pressable>
        </View>

        {showFullError ? (
          <ErrorState
            title="Couldn't load history"
            message={errorMsg}
            retryLabel="Retry"
            onRetry={() => void checkinsQuery.refetch()}
          />
        ) : (
          <>
            {/* Day-of-week headers */}
            <View style={styles.grid}>
              {DAY_LABELS.map((l) => (
                <View key={l} style={styles.cell}>
                  <AppText variant="caption" color={theme.colors.textFaint} style={styles.dayHeader}>
                    {l}
                  </AppText>
                </View>
              ))}

              {/* Calendar cells */}
              {isInitialLoading
                ? Array.from({ length: 35 }).map((_, i) => (
                    <View key={i} style={styles.cell}>
                      <Skeleton width={36} height={36} borderRadius={18} />
                    </View>
                  ))
                : calendar.map((day, i) => (
                    <Pressable
                      key={i}
                      style={styles.cell}
                      onPress={() => void handleDayPress(day)}
                      disabled={!day.checkin}
                    >
                      <View style={[styles.dayCircle, getDayCircleStyle(day.status)]}>
                        {day.date ? (
                          day.status === "done" ? (
                            <Check size={13} color={theme.colors.background} strokeWidth={2.5} />
                          ) : day.status === "grace" ? (
                            <Shield size={12} color={theme.colors.grace} strokeWidth={1.75} />
                          ) : day.status === "rest" ? (
                            <Moon size={12} color={theme.colors.rest} strokeWidth={1.75} />
                          ) : (
                            <AppText
                              style={[
                                styles.dayNum,
                                { color: getDayNumColor(day.status) },
                              ]}
                            >
                              {day.date.slice(-2).replace(/^0/, "")}
                            </AppText>
                          )
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
            </View>

            {isInitialLoading && isSlowLoading && (
              <AppText variant="caption" color={theme.colors.textMuted} style={styles.wakingText}>
                {WAKING_MESSAGE}
              </AppText>
            )}

            {/* Legend */}
            <View style={styles.legend}>
              <LegendItem color={theme.colors.success} label="Checked in" />
              <LegendItem
                color="rgba(255,176,32,0.14)"
                borderColor={theme.colors.grace}
                label="Grace"
                icon={<Shield size={9} color={theme.colors.grace} strokeWidth={1.75} />}
              />
              <LegendItem
                color="rgba(124,140,255,0.14)"
                label="Rest"
                icon={<Moon size={9} color={theme.colors.rest} strokeWidth={1.75} />}
              />
              <LegendItem color="rgba(255,92,92,0.3)"  label="Missed" />
            </View>
          </>
        )}
      </ScrollView>

      {/* Day detail modal */}
      <Modal
        visible={!!selected}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Pressable style={styles.modalClose} onPress={() => setSelected(null)}>
              <X size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
            </Pressable>

            {selected?.photoUri ? (
              <Image
                source={{ uri: selected.photoUri }}
                style={styles.modalPhoto}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.noPhoto}>
                <AppText variant="caption" color={theme.colors.textFaint}>No photo saved</AppText>
              </View>
            )}

            <View style={styles.modalInfo}>
              <AppText variant="bodySemiBold">
                {selected?.record.checkinDate}
              </AppText>
              {selected?.record.checkedAt && (
                <AppText variant="caption" color={theme.colors.textMuted}>
                  Checked in at{" "}
                  {new Date(selected.record.checkedAt).toLocaleTimeString("en-IN", {
                    hour:   "2-digit",
                    minute: "2-digit",
                  })}
                </AppText>
              )}
              {selected?.record.distanceM != null && (
                <AppText variant="caption" color={theme.colors.textFaint}>
                  {selected.record.distanceM} m from gym
                </AppText>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function LegendItem({
  color,
  borderColor,
  label,
  icon,
}: {
  color: string;
  borderColor?: string;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendDot,
          { backgroundColor: color },
          borderColor ? { borderWidth: 1, borderColor } : undefined,
        ]}
      >
        {icon}
      </View>
      <AppText variant="caption" color={theme.colors.textFaint}>{label}</AppText>
    </View>
  );
}

function getDayCircleStyle(status: DayStatus): object {
  switch (status) {
    case "done":   return { backgroundColor: theme.colors.success, borderColor: theme.colors.success };
    case "grace":  return { backgroundColor: "rgba(255,176,32,0.12)", borderColor: theme.colors.grace };
    case "rest":   return { backgroundColor: "rgba(124,140,255,0.1)", borderColor: "rgba(124,140,255,0.2)" };
    case "missed": return { backgroundColor: "rgba(255,92,92,0.08)", borderColor: "rgba(255,92,92,0.15)" };
    default:       return { borderColor: "transparent", backgroundColor: "transparent" };
  }
}

function getDayNumColor(status: DayStatus): string {
  switch (status) {
    case "missed": return "rgba(255,92,92,0.5)";
    case "future": return theme.colors.textFaint;
    default:       return theme.colors.textMuted;
  }
}

const styles = StyleSheet.create({
  scroll:      { flexGrow: 1, paddingHorizontal: theme.screenPadding, paddingTop: 16, paddingBottom: 32 },
  title:       { fontSize: 28, marginBottom: 16 },
  monthNav:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  navBtn:      { padding: 4 },
  monthLabel:  { fontSize: 16 },
  grid:        { flexDirection: "row", flexWrap: "wrap" },
  cell:        { width: `${100 / 7}%`, alignItems: "center", paddingVertical: 4 },
  dayHeader:   { fontSize: 10, letterSpacing: 0.5 },
  dayCircle:   { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: "transparent" },
  dayNum:      { fontSize: 12, fontFamily: "Inter_500Medium" },
  wakingText:  { marginTop: 16, textAlign: "center", lineHeight: 20, paddingHorizontal: 12 },
  legend:      { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 16, marginTop: 20 },
  legendItem:  { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot:   { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center", padding: 24 },
  modalCard:    { width: "100%", backgroundColor: theme.colors.surface, borderRadius: theme.radius.xl, overflow: "hidden", borderWidth: 1, borderColor: theme.colors.border },
  modalClose:   { position: "absolute", top: 12, right: 12, zIndex: 10, padding: 6, backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 20 },
  modalPhoto:   { width: "100%", height: 260 },
  noPhoto:      { height: 160, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceRaised },
  modalInfo:    { padding: 20, gap: 4 },
});
