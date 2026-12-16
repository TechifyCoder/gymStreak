/**
 * Daily Progress card + Start studying + "Timer only (not counted)" link
 * + today's session list with extra minutes and sync status.
 */
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Timer } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { theme } from "../theme";
import {
  computeExtraSeconds,
  formatGoalDuration,
  formatProgressDuration,
  formatTimeIST,
} from "./studyGoalUtils";

export interface TodaySessionItem {
  id:              string;
  startedAt:       string;
  endedAt:         string;
  verifiedSeconds: number;
  frameCount:      number;
  plannedSeconds?: number | null;
  serverFlags?:    { lowFrames?: boolean; clockDrift?: boolean };
  statusLabel:     "Synced" | "Waiting to sync" | "Not counted";
}

interface StudyProgressCardProps {
  displayTodaySec:  number;
  unsyncedTodaySec: number;
  goalMinutes:      number;
  goalMet:          boolean;
  todaySessions:    TodaySessionItem[];
  onStartPress:     () => void;
  onPracticePress:  () => void;
  onSelectSession:  (item: TodaySessionItem) => void;
}

export function StudyProgressCard({
  displayTodaySec,
  unsyncedTodaySec,
  goalMinutes,
  goalMet,
  todaySessions,
  onStartPress,
  onPracticePress,
  onSelectSession,
}: StudyProgressCardProps) {
  const goalSeconds = Math.max(1, goalMinutes * 60);
  const progress = Math.max(0, Math.min(displayTodaySec / goalSeconds, 1));
  const showWillSync = unsyncedTodaySec > 0;

  return (
    <View style={styles.card}>
      <View style={styles.goalTop}>
        <AppText style={styles.bodyBold}>
          {formatProgressDuration(displayTodaySec)} of {formatGoalDuration(goalMinutes)}
        </AppText>
        {showWillSync && (
          <AppText style={styles.smallText} color={theme.colors.grace}>
            +{formatProgressDuration(unsyncedTodaySec)} will sync
          </AppText>
        )}
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width:           `${Math.round(progress * 100)}%`,
              backgroundColor: goalMet ? theme.colors.success : theme.colors.accent,
            },
          ]}
        />
      </View>

      {goalMet && (
        <AppText style={styles.safeLine} color={theme.colors.success}>
          Goal reached. Your streak is safe for today.
        </AppText>
      )}

      {todaySessions.length > 0 && (
        <View style={styles.sessionList}>
          {todaySessions.map((item) => {
            const extraSec = computeExtraSeconds(item.verifiedSeconds, item.plannedSeconds);
            const extraMin = Math.floor(extraSec / 60);
            const statusColor =
              item.statusLabel === "Synced"
                ? theme.colors.success
                : item.statusLabel === "Not counted"
                  ? theme.colors.danger
                  : theme.colors.grace;

            return (
              <Pressable
                key={item.id}
                style={styles.sessionRow}
                onPress={() => onSelectSession(item)}
              >
                <View style={styles.sessionLeft}>
                  <AppText style={styles.sessionTitle}>
                    {formatTimeIST(item.startedAt)} · {formatProgressDuration(item.verifiedSeconds)}
                  </AppText>
                  {extraMin > 0 && (
                    <AppText style={styles.extraText} color={theme.colors.success}>
                      extra +{extraMin} min
                    </AppText>
                  )}
                </View>
                <AppText style={styles.smallText} color={statusColor}>
                  {item.statusLabel}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      )}

      <PrimaryButton onPress={onStartPress}>Start studying</PrimaryButton>

      <Pressable
        style={styles.practiceBtn}
        onPress={onPracticePress}
        accessibilityRole="button"
        accessibilityLabel="Open timer only mode, not counted"
      >
        <Timer size={14} color={theme.colors.textMuted} strokeWidth={1.75} />
        <AppText style={styles.practiceText} color={theme.colors.textMuted}>
          Timer only (not counted)
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             12,
  },
  goalTop: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    flexWrap:       "wrap",
    gap:            6,
  },
  bodyBold: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  smallText: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  safeLine: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
  },
  progressTrack: {
    width:           "100%",
    height:          6,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  progressFill: {
    height:       "100%",
    borderRadius: 3,
  },
  sessionList: {
    gap: 6,
  },
  sessionRow: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "space-between",
    backgroundColor:   theme.colors.surfaceRaised,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical:   10,
  },
  sessionLeft: {
    gap: 2,
  },
  sessionTitle: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.captionLg,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  extraText: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  practiceBtn: {
    flexDirection:   "row",
    alignItems:      "center",
    justifyContent:  "center",
    gap:             6,
    paddingVertical: 6,
    minHeight:       36,
  },
  practiceText: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
  },
});
