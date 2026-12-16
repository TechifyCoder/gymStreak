/**
 * StudyStatsView — graph-first Study stats powered by StudySummary,
 * StudySessions (last 30), and Study month history (current + previous month).
 */
import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { AppText } from "../components/AppText";
import { CircleGrid } from "../components/graphs/CircleGrid";
import { CircleRow } from "../components/graphs/CircleRow";
import { VBarChart } from "../components/graphs/VBarChart";
import {
  formatStudyDuration,
  statsUnlockLine,
  studyGoalDaysThisWeekLine,
  studyGoalLast14Line,
  studyThisWeekTimeLine,
} from "../copy/insights";
import { currentMonthIST, shiftMonth, useMonthHistory } from "../hooks/useMonthHistory";
import { theme } from "../theme";
import type { HistoryDay, HistoryDayStatus, StudySessionDTO, StudySummary } from "../types/api";
import { computeStudyInsights } from "./computeStudyInsights";

interface StudyStatsViewProps {
  summary:  StudySummary;
  sessions: StudySessionDTO[];
  todayIST: string;
}

function addDaysStr(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function shortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

function weekdayMondayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 6 : wd - 1;
}

export function StudyStatsView({ summary, sessions, todayIST }: StudyStatsViewProps) {
  const curMonth = useMemo(() => currentMonthIST(), []);
  const prevMonth = useMemo(() => shiftMonth(curMonth, -1), [curMonth]);

  const curHistQuery = useMonthHistory("study", curMonth);
  const prevHistQuery = useMonthHistory("study", prevMonth);

  const dayMap = useMemo(() => {
    const map = new Map<string, HistoryDay>();
    for (const d of prevHistQuery.data?.days ?? []) map.set(d.date, d);
    for (const d of curHistQuery.data?.days ?? []) map.set(d.date, d);
    return map;
  }, [prevHistQuery.data, curHistQuery.data]);

  const activeDayCount = useMemo(() => {
    let count = 0;
    for (const d of dayMap.values()) {
      if (d.date <= todayIST && (d.status === "done" || d.status === "grace" || d.status === "missed")) {
        count += 1;
      }
    }
    return Math.max(count, new Set(sessions.map((s) => s.day_ist)).size);
  }, [dayMap, sessions, todayIST]);

  const insights = useMemo(
    () => computeStudyInsights({ sessions, summary, todayIST }),
    [sessions, summary, todayIST],
  );

  // Unlock gate: fewer than 7 days -> single friendly card, no empty graphs
  if (activeDayCount < 7) {
    return (
      <View style={styles.unlockCard}>
        <View style={styles.unlockIcon}>
          <Ionicons name="stats-chart-outline" size={24} color={theme.colors.accent} />
        </View>
        <AppText style={styles.unlockTitle}>{statsUnlockLine(activeDayCount)}</AppText>
      </View>
    );
  }

  const defaultGoalMinutes =
    summary.goalMinutes ?? Math.round((summary.todayGoalSeconds ?? summary.goalSeconds) / 60);

  // Last 14 days vertical bars
  const last14Bars = [];
  let goalDays14 = 0;
  for (let i = 13; i >= 0; i--) {
    const dStr = addDaysStr(todayIST, -i);
    const hist = dayMap.get(dStr);
    const sec = hist?.verifiedSeconds ?? 0;
    const mins = Math.floor(sec / 60);
    const reached = hist?.status === "done";
    if (reached) goalDays14 += 1;
    const dayNum = String(Number(dStr.slice(-2)));
    last14Bars.push({
      key:                dStr,
      label:              dayNum,
      value:              mins,
      highlight:          reached,
      tapReadout:         `${shortDate(dStr)} · ${formatStudyDuration(sec)}`,
      accessibilityLabel: `${shortDate(dStr)}, ${formatStudyDuration(sec)}${reached ? ", goal reached" : ""}`,
    });
  }

  // Last 30 days circle points
  const last30Points = [];
  for (let i = 29; i >= 0; i--) {
    const dStr = addDaysStr(todayIST, -i);
    const hist = dayMap.get(dStr);
    const st: HistoryDayStatus =
      hist?.status === "rest" ? "none" : (hist?.status ?? "none");
    last30Points.push({
      date:       dStr,
      status:     st,
      valueLabel: hist?.verifiedSeconds ? formatStudyDuration(hist.verifiedSeconds) : undefined,
    });
  }

  // This week & last week circle rows (Mon..Sun)
  const todayIdx = weekdayMondayIndex(todayIST);
  const thisWeekStart = addDaysStr(todayIST, -todayIdx);
  const lastWeekStart = addDaysStr(thisWeekStart, -7);

  const buildRow = (start: string): HistoryDayStatus[] =>
    Array.from({ length: 7 }).map((_, i) => {
      const dStr = addDaysStr(start, i);
      if (dStr > todayIST) return "none";
      const s = dayMap.get(dStr)?.status ?? "none";
      return s === "rest" ? "none" : s;
    });

  const thisWeekCaption =
    insights.goalDaysScheduled > 0
      ? studyGoalDaysThisWeekLine(insights.goalDaysDone, insights.goalDaysScheduled)
      : studyThisWeekTimeLine(insights.thisWeekSeconds);

  return (
    <View style={styles.content}>
      {/* Two header cards */}
      <View style={styles.row}>
        <View style={styles.headerCard}>
          <AppText style={styles.cardValue}>
            {insights.thisWeekSeconds !== null
              ? formatStudyDuration(insights.thisWeekSeconds)
              : formatStudyDuration(summary.todayVerifiedSeconds)}
          </AppText>
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            Studied this week
          </AppText>
        </View>

        <View style={styles.headerCard}>
          <AppText style={styles.cardValue}>
            {insights.goalDaysDone} of {Math.max(insights.goalDaysScheduled, insights.goalDaysDone)}
          </AppText>
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            Goal days this week
          </AppText>
        </View>
      </View>

      {/* Last 14 days vertical bars with dashed goal line */}
      <View style={styles.card}>
        <AppText style={styles.title}>Last 14 days</AppText>
        <AppText style={styles.caption} color={theme.colors.textMuted}>
          {studyGoalLast14Line(goalDays14, 14)}
        </AppText>
        <VBarChart
          items={last14Bars}
          goalValue={defaultGoalMinutes}
          showValuesOnTop={false}
          chartHeight={112}
          accessibilityLabel={studyGoalLast14Line(goalDays14, 14)}
        />
      </View>

      {/* This week & last week circle rows */}
      <View style={styles.card}>
        <AppText style={styles.title}>This week</AppText>
        {thisWeekCaption && (
          <AppText style={styles.caption} color={theme.colors.textMuted}>
            {thisWeekCaption}
          </AppText>
        )}
        <CircleRow
          rows={[
            { label: "This week", statuses: buildRow(thisWeekStart), todayIndex: todayIdx },
            { label: "Last week", statuses: buildRow(lastWeekStart) },
          ]}
          accessibilityLabel="Study this week and last week circles"
        />
      </View>

      {/* Last 30 days circle grid */}
      <View style={styles.card}>
        <AppText style={styles.title}>Last 30 days</AppText>
        <CircleGrid
          points={last30Points}
          todayDate={todayIST}
          accessibilityLabel="Study last 30 days circles"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    gap:           12,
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
});
