"use client";
/**
 * WeekStrip — 7 day circles Mon–Sun with status colours.
 */
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Check, Moon, Shield } from "lucide-react-native";
import { theme } from "../theme";
import { AppText } from "./AppText";
import type { WeekDay } from "../types/api";

interface WeekStripProps {
  week: WeekDay[];
}

export function WeekStrip({ week }: WeekStripProps) {
  return (
    <View style={styles.row}>
      {week.map((day) => (
        <DayCircle key={day.date} day={day} />
      ))}
    </View>
  );
}

function DayCircle({ day }: { day: WeekDay }) {
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (day.status === "today") {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 900 }),
          withTiming(1,    { duration: 900 }),
        ),
        -1,
        false,
      );
    } else {
      pulse.value = 1;
    }
  }, [day.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const { circleStyle, iconColor, bgColor, borderColor } = getStyles(day.status);

  return (
    <View style={styles.dayCol}>
      <Animated.View
        style={[
          styles.circle,
          circleStyle,
          { backgroundColor: bgColor, borderColor },
          day.status === "today" ? pulseStyle : undefined,
        ]}
      >
        {day.status === "done" && (
          <Check size={12} color={theme.colors.background} strokeWidth={2.5} />
        )}
        {(day.status === "rest") && (
          <Moon size={11} color={iconColor} strokeWidth={1.75} />
        )}
        {day.status === "grace" && (
          <Shield size={12} color={iconColor} strokeWidth={1.75} />
        )}
        {day.status === "missed" && (
          <View style={styles.missedDot} />
        )}
      </Animated.View>
      <AppText
        variant="caption"
        style={[
          styles.label,
          { color: getLabelColor(day.status) },
        ]}
      >
        {day.weekdayLabel}
      </AppText>
    </View>
  );
}

function getStyles(status: WeekDay["status"]): {
  circleStyle:  object;
  iconColor:    string;
  bgColor:      string;
  borderColor:  string;
} {
  switch (status) {
    case "done":
      return {
        circleStyle:  {},
        iconColor:    theme.colors.background,
        bgColor:      theme.colors.success,
        borderColor:  theme.colors.success,
      };
    case "today":
      return {
        circleStyle:  {},
        iconColor:    theme.colors.accent,
        bgColor:      "transparent",
        borderColor:  theme.colors.accent,
      };
    case "missed":
      return {
        circleStyle:  {},
        iconColor:    theme.colors.textFaint,
        bgColor:      "rgba(255,92,92,0.08)",
        borderColor:  "rgba(255,92,92,0.2)",
      };
    case "grace":
      return {
        circleStyle:  {},
        iconColor:    theme.colors.grace,
        bgColor:      "rgba(255,176,32,0.12)",
        borderColor:  theme.colors.grace,
      };
    case "rest":
      return {
        circleStyle:  {},
        iconColor:    theme.colors.rest,
        bgColor:      "rgba(124,140,255,0.1)",
        borderColor:  "rgba(124,140,255,0.25)",
      };
    case "upcoming":
    default:
      return {
        circleStyle:  {},
        iconColor:    theme.colors.textFaint,
        bgColor:      theme.colors.surfaceRaised,
        borderColor:  theme.colors.border,
      };
  }
}

function getLabelColor(status: WeekDay["status"]): string {
  switch (status) {
    case "done":     return theme.colors.success;
    case "today":    return theme.colors.accent;
    case "grace":    return theme.colors.grace;
    case "rest":     return theme.colors.rest;
    case "missed":   return theme.colors.danger;
    default:         return theme.colors.textFaint;
  }
}

const styles = StyleSheet.create({
  row: {
    flexDirection:  "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  dayCol: {
    alignItems: "center",
    gap:        6,
    flex:       1,
  },
  circle: {
    width:          32,
    height:         32,
    borderRadius:   16,
    borderWidth:    1.5,
    alignItems:     "center",
    justifyContent: "center",
  },
  missedDot: {
    width:         5,
    height:        5,
    borderRadius:  3,
    backgroundColor: "rgba(255,92,92,0.5)",
  },
  label: {
    fontSize: 10,
  },
});
