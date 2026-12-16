/**
 * Session planner bottom sheet ("How long do you want to study now?").
 * Shown when tapping "Start studying", before the pre-start checklist.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { X } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { theme } from "../theme";
import {
  defaultPlannedMinutes,
  formatGoalDuration,
  formatProgressDuration,
  getPlannerOptions,
} from "./studyGoalUtils";

interface StudyPlannerModalProps {
  visible:          boolean;
  remainingSeconds: number;
  goalMet:          boolean;
  onClose:          () => void;
  onContinue:       (plannedSeconds: number | null) => void;
}

export function StudyPlannerModal({
  visible,
  remainingSeconds,
  goalMet,
  onClose,
  onContinue,
}: StudyPlannerModalProps) {
  const recommendedMin = useMemo(
    () => defaultPlannedMinutes(remainingSeconds, goalMet),
    [remainingSeconds, goalMet],
  );

  const options = useMemo(() => {
    const base = getPlannerOptions(__DEV__);
    const hasRec = base.some((o) => o.minutes === recommendedMin);
    if (hasRec) return base;
    return [
      { label: formatGoalDuration(recommendedMin), minutes: recommendedMin },
      ...base,
    ];
  }, [recommendedMin]);

  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(recommendedMin);

  useEffect(() => {
    if (visible) {
      setSelectedMinutes(recommendedMin);
    }
  }, [visible, recommendedMin]);

  const handleContinue = () => {
    const plannedSeconds = selectedMinutes === null ? null : selectedMinutes * 60;
    onContinue(plannedSeconds);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <AppText variant="title" style={styles.titleText}>
              How long do you want to study now?
            </AppText>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close session planner"
            >
              <X size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
            </Pressable>
          </View>

          <View style={styles.chipGrid}>
            {options.map((opt) => {
              const active = selectedMinutes === opt.minutes;
              return (
                <Pressable
                  key={opt.label}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedMinutes(opt.minutes)}
                >
                  <AppText
                    style={styles.chipText}
                    color={active ? theme.colors.accent : theme.colors.text}
                  >
                    {opt.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <AppText
            style={styles.goalLine}
            color={goalMet ? theme.colors.success : theme.colors.textMuted}
          >
            {goalMet
              ? "Goal reached - extra time still counts as practice"
              : `${formatProgressDuration(remainingSeconds)} left to reach today's goal`}
          </AppText>

          <PrimaryButton onPress={handleContinue}>Continue</PrimaryButton>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex:            1,
    justifyContent:  "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.72)",
  },
  sheet: {
    backgroundColor:      theme.colors.surface,
    borderTopLeftRadius:  theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth:          1,
    borderBottomWidth:    0,
    borderColor:          theme.colors.border,
    paddingHorizontal:    theme.screenPadding,
    paddingTop:           20,
    paddingBottom:        32,
    gap:                  16,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "flex-start",
    justifyContent: "space-between",
    gap:            12,
  },
  titleText: {
    flex: 1,
  },
  closeBtn: {
    width:          40,
    height:         40,
    alignItems:     "center",
    justifyContent: "center",
  },
  chipGrid: {
    flexDirection: "row",
    flexWrap:      "wrap",
    gap:           8,
  },
  chip: {
    minWidth:          "30%",
    flexGrow:          1,
    minHeight:         46,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    backgroundColor:   theme.colors.surfaceRaised,
    alignItems:        "center",
    justifyContent:    "center",
    paddingHorizontal: 12,
  },
  chipActive: {
    borderColor:     theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  chipText: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    fontVariant: ["tabular-nums"],
  },
  goalLine: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
    lineHeight:  18,
  },
});
