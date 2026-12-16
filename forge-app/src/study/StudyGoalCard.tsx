/**
 * Small "Daily goal" card shown inside StudyHomeView.
 */
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Target } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { theme } from "../theme";
import type { PendingStudyGoal } from "../types/api";
import { formatGoalDuration } from "./studyGoalUtils";

interface StudyGoalCardProps {
  goalMinutes: number;
  pendingGoal: PendingStudyGoal | null;
  onChangePress: () => void;
}

export function StudyGoalCard({
  goalMinutes,
  pendingGoal,
  onChangePress,
}: StudyGoalCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleWrap}>
          <Target size={16} color={theme.colors.accent} strokeWidth={1.75} />
          <View style={styles.labelCol}>
            <AppText style={styles.label} color={theme.colors.textMuted}>
              Daily goal
            </AppText>
            <AppText style={styles.value}>
              {formatGoalDuration(goalMinutes)}
            </AppText>
          </View>
        </View>

        <Pressable
          style={styles.changeBtn}
          onPress={onChangePress}
          accessibilityRole="button"
          accessibilityLabel="Change daily study goal"
        >
          <AppText style={styles.changeText} color={theme.colors.accent}>
            Change
          </AppText>
        </Pressable>
      </View>

      {pendingGoal && (
        <AppText style={styles.pendingLine} color={theme.colors.grace}>
          New goal {formatGoalDuration(pendingGoal.minutes)} starts tomorrow
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical:   14,
    gap:               6,
  },
  topRow: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  titleWrap: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           10,
  },
  labelCol: {
    gap: 1,
  },
  label: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
  },
  value: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  changeBtn: {
    paddingHorizontal: 14,
    paddingVertical:   8,
    minHeight:         36,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.accentGlow,
    backgroundColor:   theme.colors.accentSoft,
    alignItems:        "center",
    justifyContent:    "center",
  },
  changeText: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.caption,
  },
  pendingLine: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
  },
});
