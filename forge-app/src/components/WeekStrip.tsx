"use client";
/**
 * WeekStrip — 7 circular day cells Mon–Sun sharing DayCell with History.
 */
import React, { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { theme } from "../theme";
import type { WeekDay } from "../types/api";
import { AppText } from "./AppText";
import { DayCell, getCircleCellDiameter } from "./DayCell";

interface WeekStripProps {
  week: WeekDay[];
}

export function WeekStrip({ week }: WeekStripProps) {
  const { width } = useWindowDimensions();
  // Account for 16px screen padding on each side and 8px gaps between 7 cells
  const diameter = getCircleCellDiameter(width);

  return (
    <View style={styles.row}>
      {week.map((day) => (
        <WeekDayItem key={day.date} day={day} diameter={diameter} />
      ))}
    </View>
  );
}

function WeekDayItem({ day, diameter }: { day: WeekDay; diameter: number }) {
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (day.status === "today") {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 900 }),
          withTiming(1, { duration: 900 }),
        ),
        -1,
        false,
      );
    } else {
      pulse.value = 1;
    }
  }, [day.status, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const labelColor =
    day.status === "done"
      ? theme.colors.success
      : day.status === "today"
        ? theme.colors.accent
        : day.status === "grace"
          ? theme.colors.grace
          : theme.colors.textMuted;

  return (
    <View style={styles.col}>
      <Animated.View style={day.status === "today" ? pulseStyle : undefined}>
        <DayCell
          status={day.status}
          diameter={diameter}
          isToday={day.status === "today"}
        />
      </Animated.View>
      <AppText style={[styles.label, { color: labelColor }]} numberOfLines={1}>
        {day.weekdayLabel.slice(0, 1)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection:  "row",
    justifyContent: "center",
    gap:            8,
  },
  col: {
    alignItems: "center",
    gap:        4,
  },
  label: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
  },
});
