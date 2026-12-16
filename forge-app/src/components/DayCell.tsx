/**
 * Shared circular day cell used by both the History calendar (Gym & Study)
 * and the Home WeekStrip.
 *
 * Diameter formula: (screen width - 32 - 6 * 8) / 7, capped at 44.
 * Every state includes a shape cue, not only a color.
 */
import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "../theme";
import { AppText } from "./AppText";

export type DayCellStatus =
  | "done"
  | "grace"
  | "missed"
  | "rest"
  | "none"
  | "today"
  | "upcoming";

export function getCircleCellDiameter(screenWidth: number): number {
  const raw = Math.floor((screenWidth - 32 - 6 * 8) / 7);
  return Math.max(32, Math.min(44, raw));
}

interface DayCellProps {
  status:          DayCellStatus;
  diameter:        number;
  dayNumber?:      string;
  isToday?:        boolean;
  isTodayPending?: boolean;
  isSelected?:     boolean;
}

export function DayCell({
  status,
  diameter,
  dayNumber,
  isToday = false,
  isTodayPending = false,
  isSelected = false,
}: DayCellProps) {
  const effectiveToday = isToday || status === "today";
  const ringStyle = getRingStyle(status, effectiveToday, isSelected);
  const cue = renderCue(status, isTodayPending, dayNumber);

  return (
    <View
      style={[
        styles.cell,
        {
          width:        diameter,
          height:       diameter,
          borderRadius: theme.radius.full,
        },
        ringStyle,
      ]}
    >
      {cue}
    </View>
  );
}

function getRingStyle(
  status: DayCellStatus,
  isToday: boolean,
  isSelected: boolean,
): object {
  const borderWidth = isSelected ? 2.5 : 1.5;

  if (status === "done") {
    return {
      backgroundColor: theme.colors.success,
      borderColor:     isToday ? theme.colors.accent : theme.colors.success,
      borderWidth:     isSelected || isToday ? 2.5 : 1.5,
    };
  }
  if (status === "grace") {
    return {
      backgroundColor: "transparent",
      borderColor:     isToday ? theme.colors.accent : theme.colors.grace,
      borderWidth,
    };
  }
  if (status === "missed") {
    return {
      backgroundColor: "transparent",
      borderColor:     isToday ? theme.colors.accent : theme.colors.missedLine,
      borderWidth,
    };
  }
  if (status === "rest") {
    return {
      backgroundColor: "transparent",
      borderColor:     isToday ? theme.colors.accent : theme.colors.border,
      borderWidth,
    };
  }
  if (isToday) {
    return {
      backgroundColor: "transparent",
      borderColor:     theme.colors.accent,
      borderWidth:     isSelected ? 2.5 : 2,
    };
  }
  return {
    backgroundColor: "transparent",
    borderColor:     theme.colors.border,
    borderWidth,
  };
}

function renderCue(
  status: DayCellStatus,
  isTodayPending: boolean,
  dayNumber?: string,
): React.ReactNode {
  // Compact calendar cell with day number + tiny shape cue
  if (dayNumber !== undefined) {
    if (status === "done") {
      return (
        <View style={styles.numWrap}>
          <Ionicons name="checkmark" size={14} color={theme.colors.background} />
        </View>
      );
    }
    if (status === "grace") {
      return (
        <AppText style={[styles.glyph, { color: theme.colors.grace }]}>G</AppText>
      );
    }
    if (status === "missed") {
      return (
        <View style={styles.missedWrap}>
          <AppText style={[styles.numText, { color: theme.colors.missed }]}>
            {dayNumber}
          </AppText>
          <View style={styles.missedDot} />
        </View>
      );
    }
    if (status === "rest") {
      return (
        <Ionicons name="remove-outline" size={16} color={theme.colors.textMuted} />
      );
    }
    if (isTodayPending) {
      return (
        <View style={styles.missedWrap}>
          <AppText style={[styles.numText, { color: theme.colors.text }]}>
            {dayNumber}
          </AppText>
          <View style={styles.todayDot} />
        </View>
      );
    }
    return (
      <AppText style={[styles.numText, { color: theme.colors.textFaint }]}>
        {dayNumber}
      </AppText>
    );
  }

  // WeekStrip circle (no day number inside)
  if (status === "done") {
    return <Ionicons name="checkmark" size={16} color={theme.colors.background} />;
  }
  if (status === "grace") {
    return (
      <AppText style={[styles.glyph, { color: theme.colors.grace }]}>G</AppText>
    );
  }
  if (status === "missed") {
    return <View style={styles.missedDot} />;
  }
  if (status === "rest") {
    return <Ionicons name="remove-outline" size={16} color={theme.colors.textMuted} />;
  }
  if (status === "today" || isTodayPending) {
    return <View style={styles.todayDot} />;
  }
  return null;
}

const styles = StyleSheet.create({
  cell: {
    alignItems:     "center",
    justifyContent: "center",
  },
  numWrap: {
    alignItems:     "center",
    justifyContent: "center",
  },
  missedWrap: {
    alignItems:     "center",
    justifyContent: "center",
    gap:            2,
  },
  numText: {
    fontFamily:         theme.fonts.bodyMedium,
    fontSize:           theme.fontSize.caption,
    lineHeight:         14,
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  glyph: {
    fontFamily:         theme.fonts.bodySemiBold,
    fontSize:           theme.fontSize.caption,
    lineHeight:         14,
    includeFontPadding: false,
  },
  missedDot: {
    width:           5,
    height:          5,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.missed,
  },
  todayDot: {
    width:           5,
    height:          5,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.accent,
  },
});
