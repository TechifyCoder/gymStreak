/**
 * Bottom sheet modal to change the daily Study goal (PUT /api/v1/study/goal).
 * - Preset chips: 30 min, 1 h, 2 h, 3 h, 4 h, 5 h.
 * - Custom stepper: +/- 15 min (30 min to 5 h).
 * - Shows battery warning at 4 h or more.
 * - Disables Save while offline. Never displays raw errors.
 */
import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { BatteryWarning, Minus, Plus, WifiOff, X } from "lucide-react-native";

import { api, ApiError } from "../api/client";
import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { queryClient, queryKeys } from "../lib/queryClient";
import { theme } from "../theme";
import type { StudyGoalResponse } from "../types/api";
import {
  formatGoalDuration,
  STUDY_BATTERY_WARN_MINUTES,
  STUDY_GOAL_CHIP_MINUTES,
  STUDY_GOAL_MAX_MINUTES,
  STUDY_GOAL_MIN_MINUTES,
  STUDY_GOAL_STEP_MINUTES,
} from "./studyGoalUtils";

interface StudyGoalModalProps {
  visible:        boolean;
  initialMinutes: number;
  isOffline:      boolean;
  onClose:        () => void;
  onSaved:        () => void;
}

export function StudyGoalModal({
  visible,
  initialMinutes,
  isOffline,
  onClose,
  onSaved,
}: StudyGoalModalProps) {
  const [selectedMinutes, setSelectedMinutes] = useState(initialMinutes);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const clamped = Math.max(
      STUDY_GOAL_MIN_MINUTES,
      Math.min(STUDY_GOAL_MAX_MINUTES, initialMinutes),
    );
    setSelectedMinutes(clamped);
    setErrorMsg(null);
  }, [visible, initialMinutes]);

  const adjustStep = (delta: number) => {
    setErrorMsg(null);
    setSelectedMinutes((prev) =>
      Math.max(STUDY_GOAL_MIN_MINUTES, Math.min(STUDY_GOAL_MAX_MINUTES, prev + delta)),
    );
  };

  const handleSave = async () => {
    if (isOffline || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.put<StudyGoalResponse>("/api/v1/study/goal", { minutes: selectedMinutes });
      await queryClient.invalidateQueries({ queryKey: queryKeys.studySummary });
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setErrorMsg("Connect to the internet to change your goal");
      } else {
        setErrorMsg("Couldn't save your goal. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const showBatteryWarning = selectedMinutes >= STUDY_BATTERY_WARN_MINUTES;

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
            <AppText variant="title">Daily study goal</AppText>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close goal picker"
            >
              <X size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
            </Pressable>
          </View>

          <View style={styles.chipGrid}>
            {STUDY_GOAL_CHIP_MINUTES.map((mins) => {
              const active = selectedMinutes === mins;
              return (
                <Pressable
                  key={mins}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setErrorMsg(null);
                    setSelectedMinutes(mins);
                  }}
                >
                  <AppText
                    style={styles.chipText}
                    color={active ? theme.colors.accent : theme.colors.text}
                  >
                    {formatGoalDuration(mins)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.stepperRow}>
            <AppText style={styles.bodyText} color={theme.colors.textMuted}>
              Custom
            </AppText>
            <View style={styles.stepperControls}>
              <Pressable
                style={[
                  styles.stepBtn,
                  selectedMinutes <= STUDY_GOAL_MIN_MINUTES && styles.stepBtnDisabled,
                ]}
                disabled={selectedMinutes <= STUDY_GOAL_MIN_MINUTES}
                onPress={() => adjustStep(-STUDY_GOAL_STEP_MINUTES)}
                accessibilityRole="button"
                accessibilityLabel="Decrease goal by 15 minutes"
              >
                <Minus size={18} color={theme.colors.text} strokeWidth={1.75} />
              </Pressable>
              <AppText style={styles.stepperValue}>
                {formatGoalDuration(selectedMinutes)}
              </AppText>
              <Pressable
                style={[
                  styles.stepBtn,
                  selectedMinutes >= STUDY_GOAL_MAX_MINUTES && styles.stepBtnDisabled,
                ]}
                disabled={selectedMinutes >= STUDY_GOAL_MAX_MINUTES}
                onPress={() => adjustStep(STUDY_GOAL_STEP_MINUTES)}
                accessibilityRole="button"
                accessibilityLabel="Increase goal by 15 minutes"
              >
                <Plus size={18} color={theme.colors.text} strokeWidth={1.75} />
              </Pressable>
            </View>
          </View>

          <AppText style={styles.explainText} color={theme.colors.textMuted}>
            Your streak counts when all your study sessions today add up to your goal. New goals start tomorrow.
          </AppText>

          {showBatteryWarning && (
            <View style={styles.warnBox}>
              <BatteryWarning size={16} color={theme.colors.grace} strokeWidth={1.75} />
              <AppText style={styles.warnText} color={theme.colors.grace}>
                Long goals use a lot of battery. Plug in your charger and study in 2 or 3 sessions.
              </AppText>
            </View>
          )}

          {(isOffline || errorMsg) && (
            <View style={styles.offlineBox}>
              <WifiOff size={15} color={theme.colors.danger} strokeWidth={1.75} />
              <AppText style={styles.warnText} color={theme.colors.danger}>
                {isOffline ? "Connect to the internet to change your goal" : errorMsg}
              </AppText>
            </View>
          )}

          <PrimaryButton
            onPress={() => void handleSave()}
            disabled={isOffline}
            loading={saving}
          >
            Save
          </PrimaryButton>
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
    gap:                  14,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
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
    minHeight:         44,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    backgroundColor:   theme.colors.surfaceRaised,
    alignItems:        "center",
    justifyContent:    "center",
    paddingHorizontal: 10,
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
  stepperRow: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "space-between",
    backgroundColor:   theme.colors.surfaceRaised,
    borderRadius:      theme.radius.lg,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical:   10,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           12,
  },
  stepBtn: {
    width:           40,
    height:          40,
    borderRadius:    theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  stepBtnDisabled: {
    opacity: 0.35,
  },
  stepperValue: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    color:       theme.colors.text,
    minWidth:    76,
    textAlign:   "center",
    fontVariant: ["tabular-nums"],
  },
  bodyText: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.body,
  },
  explainText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
    lineHeight: 18,
  },
  warnBox: {
    flexDirection:   "row",
    alignItems:      "flex-start",
    gap:             8,
    backgroundColor: theme.colors.graceSoft,
    borderWidth:     1,
    borderColor:     theme.colors.graceLine,
    borderRadius:    theme.radius.md,
    padding:         12,
  },
  offlineBox: {
    flexDirection:   "row",
    alignItems:      "center",
    gap:             8,
    backgroundColor: theme.colors.missedSoft,
    borderWidth:     1,
    borderColor:     theme.colors.missedLine,
    borderRadius:    theme.radius.md,
    padding:         12,
  },
  warnText: {
    flex:       1,
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
    lineHeight: 18,
  },
});
