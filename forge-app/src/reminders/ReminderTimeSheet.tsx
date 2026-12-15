/**
 * ReminderTimeSheet — bottom-sheet time picker (no native datetimepicker).
 *
 * - Hour stepper (- / +) wrapping 1–12
 * - Minute chips: 00, 15, 30, 45
 * - AM / PM toggle
 * - Save / Cancel buttons
 */
import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Minus, Plus } from "lucide-react-native";

import { theme } from "../theme";
import { AppText } from "../components/AppText";

const MINUTE_CHIPS = [0, 15, 30, 45] as const;

type Period = "AM" | "PM";

export function to12Hour(hour24: number): { hour12: number; period: Period } {
  const period: Period = hour24 >= 12 ? "PM" : "AM";
  const mod = hour24 % 12;
  return { hour12: mod === 0 ? 12 : mod, period };
}

export function to24Hour(hour12: number, period: Period): number {
  const base = hour12 % 12; // 12 -> 0
  return period === "PM" ? base + 12 : base;
}

export function formatTime12h(hour24: number, minute: number): string {
  const { hour12, period } = to12Hour(hour24);
  const mm = String(minute).padStart(2, "0");
  return `${hour12}:${mm} ${period}`;
}

interface ReminderTimeSheetProps {
  visible: boolean;
  hour:    number; // 0..23
  minute:  number; // 0..59
  onSave:  (next: { hour: number; minute: number }) => void;
  onCancel: () => void;
}

export function ReminderTimeSheet({
  visible,
  hour,
  minute,
  onSave,
  onCancel,
}: ReminderTimeSheetProps) {
  const [hour12, setHour12] = useState<number>(6);
  const [selectedMinute, setSelectedMinute] = useState<number>(0);
  const [period, setPeriod] = useState<Period>("PM");

  useEffect(() => {
    if (!visible) return;
    const converted = to12Hour(hour);
    setHour12(converted.hour12);
    setPeriod(converted.period);
    setSelectedMinute(minute);
  }, [visible, hour, minute]);

  const stepHour = (delta: -1 | 1) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHour12((prev) => {
      if (delta === 1) return prev === 12 ? 1 : prev + 1;
      return prev === 1 ? 12 : prev - 1;
    });
  };

  const selectPeriod = (next: Period) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPeriod(next);
  };

  const selectMinute = (m: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedMinute(m);
  };

  const handleSave = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSave({ hour: to24Hour(hour12, period), minute: selectedMinute });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <AppText variant="title" style={styles.title}>
            Reminder time
          </AppText>

          {/* Hour stepper + AM/PM */}
          <View style={styles.mainRow}>
            <View style={styles.stepper}>
              <Pressable style={styles.stepBtn} onPress={() => stepHour(-1)} hitSlop={8}>
                <Minus size={18} color={theme.colors.text} strokeWidth={1.75} />
              </Pressable>
              <AppText variant="heading" style={styles.hourText}>
                {hour12}
              </AppText>
              <Pressable style={styles.stepBtn} onPress={() => stepHour(1)} hitSlop={8}>
                <Plus size={18} color={theme.colors.text} strokeWidth={1.75} />
              </Pressable>
            </View>

            <View style={styles.periodToggle}>
              {(["AM", "PM"] as const).map((p) => (
                <Pressable
                  key={p}
                  style={[styles.periodBtn, period === p && styles.periodBtnActive]}
                  onPress={() => selectPeriod(p)}
                >
                  <AppText
                    variant="captionMedium"
                    color={period === p ? theme.colors.accent : theme.colors.textMuted}
                  >
                    {p}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Minute chips */}
          <AppText variant="caption" color={theme.colors.textFaint} style={styles.label}>
            MINUTES
          </AppText>
          <View style={styles.minuteRow}>
            {MINUTE_CHIPS.map((m) => {
              const active = selectedMinute === m;
              return (
                <Pressable
                  key={m}
                  style={[styles.minuteChip, active && styles.minuteChipActive]}
                  onPress={() => selectMinute(m)}
                >
                  <AppText
                    variant="bodyMedium"
                    color={active ? theme.colors.accent : theme.colors.textMuted}
                  >
                    :{String(m).padStart(2, "0")}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {/* Selected preview */}
          <AppText variant="caption" color={theme.colors.textMuted} style={styles.preview}>
            Selected: {formatTime12h(to24Hour(hour12, period), selectedMinute)}
          </AppText>

          {/* Actions */}
          <View style={styles.actions}>
            <Pressable style={styles.cancelBtn} onPress={onCancel}>
              <AppText variant="bodySemiBold" color={theme.colors.textMuted}>
                Cancel
              </AppText>
            </Pressable>
            <Pressable style={styles.saveBtn} onPress={handleSave}>
              <AppText variant="bodySemiBold" color={theme.colors.background}>
                Save
              </AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex:            1,
    justifyContent:  "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  sheet: {
    backgroundColor:      theme.colors.surface,
    borderTopLeftRadius:  theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth:          1,
    borderBottomWidth:    0,
    borderColor:          theme.colors.border,
    paddingHorizontal:    theme.screenPadding,
    paddingTop:           12,
    paddingBottom:        32,
    gap:                  16,
  },
  handle: {
    alignSelf:       "center",
    width:           40,
    height:          4,
    borderRadius:    2,
    backgroundColor: theme.colors.border,
    marginBottom:    4,
  },
  title: {
    textAlign: "center",
  },
  mainRow: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    gap:            12,
  },
  stepper: {
    flex:            1,
    flexDirection:   "row",
    alignItems:      "center",
    justifyContent:  "space-between",
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius:    theme.radius.lg,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         8,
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
  hourText: {
    fontSize:           32,
    lineHeight:         38,
    minWidth:           44,
    textAlign:          "center",
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  periodToggle: {
    flexDirection:   "column",
    gap:             6,
  },
  periodBtn: {
    paddingHorizontal: 16,
    paddingVertical:   10,
    borderRadius:      theme.radius.md,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    alignItems:        "center",
  },
  periodBtnActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor:     theme.colors.accent,
  },
  label: {
    letterSpacing: 1,
    marginTop:     4,
  },
  minuteRow: {
    flexDirection: "row",
    gap:           8,
  },
  minuteChip: {
    flex:            1,
    paddingVertical: 12,
    borderRadius:    theme.radius.md,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
  },
  minuteChipActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor:     theme.colors.accent,
  },
  preview: {
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    gap:           12,
    marginTop:     4,
  },
  cancelBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
  },
  saveBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.accent,
    alignItems:      "center",
  },
});
