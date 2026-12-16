/**
 * CircleGrid — 7-per-row grid of circular DayCells (e.g. last 30 days, oldest first).
 * Pure presentational; no data fetching inside.
 */
import React, { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { theme } from "../../theme";
import type { HistoryDayStatus } from "../../types/api";
import { AppText } from "../AppText";
import { DayCell } from "../DayCell";

export interface CircleGridPoint {
  date:        string;
  status:      HistoryDayStatus;
  valueLabel?: string;
}

interface CircleGridProps {
  points:             CircleGridPoint[];
  todayDate:          string;
  accessibilityLabel: string;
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

function statusWord(status: HistoryDayStatus, isToday: boolean): string {
  if (status === "done") return "done";
  if (status === "grace") return "free pass";
  if (status === "missed") return "missed";
  if (status === "rest") return "rest";
  return isToday ? "today" : "no record";
}

export function CircleGrid({ points, todayDate, accessibilityLabel }: CircleGridProps) {
  const { width } = useWindowDimensions();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Inside 16px screen pad + 16px card pad, 7 circles with 6 gaps of 8px
  const raw = Math.floor((width - 32 - 32 - 6 * 8) / 7);
  const diameter = Math.max(28, Math.min(40, raw));
  const rowWidth = diameter * 7 + 6 * 8;

  const selectedPoint = points.find((p) => p.date === selectedDate) ?? null;

  return (
    <View style={styles.wrap} accessibilityLabel={accessibilityLabel}>
      <View style={[styles.grid, { width: rowWidth }]}>
        {points.map((point) => {
          const isToday = point.date === todayDate;
          const isSelected = selectedDate === point.date;
          const label = point.valueLabel
            ? `${shortDate(point.date)} — ${point.valueLabel}`
            : `${shortDate(point.date)} — ${statusWord(point.status, isToday)}`;
          return (
            <Pressable
              key={point.date}
              onPress={() => setSelectedDate(point.date)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={label}
            >
              <DayCell
                status={point.status}
                diameter={diameter}
                isToday={isToday}
                isSelected={isSelected}
              />
            </Pressable>
          );
        })}
      </View>

      {selectedPoint && (
        <AppText style={styles.readout} color={theme.colors.textMuted} numberOfLines={1}>
          {selectedPoint.valueLabel
            ? `${shortDate(selectedPoint.date)} — ${selectedPoint.valueLabel}`
            : `${shortDate(selectedPoint.date)} — ${statusWord(selectedPoint.status, selectedPoint.date === todayDate)}`}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    gap:        8,
  },
  grid: {
    flexDirection: "row",
    flexWrap:      "wrap",
    gap:           8,
  },
  readout: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
});
