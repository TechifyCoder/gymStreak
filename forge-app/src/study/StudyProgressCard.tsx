/**
 * Daily Progress card + Start studying + "Timer only (not counted)" link
 * + today's session list with extra minutes and sync status.
 */
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { theme } from "../theme";
import type { PendingStudyGoal } from "../types/api";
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
  pendingGoal?:     PendingStudyGoal | null;
  goalMet:          boolean;
  todaySessions:    TodaySessionItem[];
  onChangeGoal?:    () => void;
  onStartPress:     () => void;
  onPracticePress:  () => void;
  onSelectSession:  (item: TodaySessionItem) => void;
}

export function StudyProgressCard({
  displayTodaySec,
  unsyncedTodaySec,
  goalMinutes,
  pendingGoal,
  goalMet,
  todaySessions,
  onChangeGoal,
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
        {onChangeGoal ? (
          <Pressable
            style={styles.changeLink}
            onPress={onChangeGoal}
            accessibilityRole="button"
            accessibilityLabel="Change daily study goal"
          >
            <AppText style={styles.changeText} color={theme.colors.accent}>
              Change goal
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {pendingGoal && (
        <AppText style={styles.smallText} color={theme.colors.grace}>
          New goal {formatGoalDuration(pendingGoal.minutes)} starts tomorrow
        </AppText>
      )}

      {showWillSync && (
        <AppText style={styles.smallText} color={theme.colors.grace}>
          +{formatProgressDuration(unsyncedTodaySec)} will sync
        </AppText>
      )}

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
        <Ionicons name="timer-outline" size={20} color={theme.colors.textMuted} />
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
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  progressFill: {
    height:       "100%",
    borderRadius: theme.radius.full,
  },
  changeLink: {
    minHeight:       44,
    justifyContent:  "center",
    paddingHorizontal: 8,
  },
  changeText: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.caption,
  },
  sessionList: {
    gap: 8,
  },
  sessionRow: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "space-between",
    backgroundColor:   theme.colors.surfaceRaised,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical:   12,
    minHeight:         44,
  },
  sessionLeft: {
    gap: 4,
  },
  sessionTitle: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.body,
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
    gap:             8,
    minHeight:       44,
  },
  practiceText: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
  },
});
