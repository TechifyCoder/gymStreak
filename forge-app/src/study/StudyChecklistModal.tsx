/**
 * Pre-start checklist modal for Study mode.
 * Checks camera permission and battery level before launching study-session.
 */
import React, { useState } from "react";
import { Linking, Modal, Pressable, StyleSheet, View } from "react-native";
import { useCameraPermissions } from "expo-camera";
import * as Battery from "expo-battery";
import { BatteryWarning, Camera, CheckCircle2, X } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { theme } from "../theme";

interface StudyChecklistModalProps {
  visible: boolean;
  onClose: () => void;
  onStart: () => void;
}

const CHECKLIST_ITEMS = [
  "Prop your phone so the camera sees your desk and book",
  "Plug in the charger for long sessions",
  "Keep the app open, the screen stays on",
] as const;

export function StudyChecklistModal({
  visible,
  onClose,
  onStart,
}: StudyChecklistModalProps) {
  const [, requestPermission, getPermission] = useCameraPermissions();
  const [camDenied, setCamDenied] = useState(false);
  const [lowBatteryPct, setLowBatteryPct] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);

  const resetAndClose = () => {
    setCamDenied(false);
    setLowBatteryPct(null);
    onClose();
  };

  const handleStartPress = async () => {
    setChecking(true);
    setCamDenied(false);
    try {
      // 1. Camera permission check
      let perm = await getPermission();
      if (!perm.granted) {
        perm = await requestPermission();
      }
      if (!perm.granted) {
        setCamDenied(true);
        return;
      }

      // 2. Battery check (< 20% and not charging)
      try {
        const [level, state] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        const isCharging =
          state === Battery.BatteryState.CHARGING ||
          state === Battery.BatteryState.FULL;
        if (level >= 0 && level < 0.2 && !isCharging) {
          setLowBatteryPct(Math.round(level * 100));
          return;
        }
      } catch (err) {
        console.warn("[study] battery check failed (continuing):", String(err));
      }

      resetAndClose();
      onStart();
    } finally {
      setChecking(false);
    }
  };

  const handleOpenSettings = () => {
    void Linking.openSettings().catch((err) => {
      console.warn("[study] openSettings failed:", String(err));
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={resetAndClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={resetAndClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <AppText variant="title">Before you start</AppText>
            <Pressable
              onPress={resetAndClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close checklist"
            >
              <X size={20} color={theme.colors.textMuted} strokeWidth={1.75} />
            </Pressable>
          </View>

          {lowBatteryPct !== null ? (
            <View style={styles.warningWrap}>
              <BatteryWarning size={32} color={theme.colors.grace} strokeWidth={1.75} />
              <AppText variant="bodySemiBold" style={styles.centerText}>
                Battery is at {lowBatteryPct}%
              </AppText>
              <AppText variant="body" color={theme.colors.textMuted} style={styles.centerText}>
                Your phone is not charging. Long study sessions work best plugged in.
              </AppText>
              <View style={styles.btnRow}>
                <Pressable style={styles.secondaryBtn} onPress={resetAndClose}>
                  <AppText variant="bodySemiBold" color={theme.colors.textMuted}>
                    Cancel
                  </AppText>
                </Pressable>
                <Pressable
                  style={styles.warnStartBtn}
                  onPress={() => {
                    resetAndClose();
                    onStart();
                  }}
                >
                  <AppText variant="bodySemiBold" color={theme.colors.background}>
                    Start anyway
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.list}>
                {CHECKLIST_ITEMS.map((line) => (
                  <View key={line} style={styles.listRow}>
                    <CheckCircle2 size={18} color={theme.colors.accent} strokeWidth={1.75} />
                    <AppText variant="body" color={theme.colors.text} style={styles.listText}>
                      {line}
                    </AppText>
                  </View>
                ))}
              </View>

              {camDenied && (
                <View style={styles.deniedBox}>
                  <View style={styles.deniedHeader}>
                    <Camera size={16} color={theme.colors.danger} strokeWidth={1.75} />
                    <AppText variant="captionMedium" color={theme.colors.danger}>
                      Camera permission is required to record study frames.
                    </AppText>
                  </View>
                  <Pressable style={styles.settingsBtn} onPress={handleOpenSettings}>
                    <AppText variant="captionMedium" color={theme.colors.accent}>
                      Open Settings
                    </AppText>
                  </Pressable>
                </View>
              )}

              <PrimaryButton onPress={() => void handleStartPress()} loading={checking}>
                Start
              </PrimaryButton>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex:            1,
    justifyContent:  "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.7)",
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
    gap:                  18,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  closeBtn: {
    width:          36,
    height:         36,
    alignItems:     "center",
    justifyContent: "center",
  },
  list: {
    gap: 14,
  },
  listRow: {
    flexDirection: "row",
    alignItems:    "flex-start",
    gap:           12,
  },
  listText: {
    flex:       1,
    lineHeight: 22,
  },
  deniedBox: {
    backgroundColor: theme.colors.missedSoft,
    borderWidth:     1,
    borderColor:     theme.colors.missedLine,
    borderRadius:    theme.radius.md,
    padding:         12,
    gap:             10,
  },
  deniedHeader: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  settingsBtn: {
    alignSelf:         "flex-start",
    paddingHorizontal: 14,
    paddingVertical:   8,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.accent,
    backgroundColor:   theme.colors.accentSoft,
  },
  warningWrap: {
    alignItems: "center",
    gap:        12,
    paddingTop: 4,
  },
  centerText: {
    textAlign:  "center",
    lineHeight: 21,
  },
  btnRow: {
    flexDirection: "row",
    gap:           12,
    width:         "100%",
    marginTop:     8,
  },
  secondaryBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
  },
  warnStartBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.grace,
    alignItems:      "center",
  },
});
