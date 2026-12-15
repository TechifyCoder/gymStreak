/**
 * ReminderPermissionModal — pre-permission explanation shown before the OS prompt.
 */
import React from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Bell } from "lucide-react-native";

import { theme } from "../theme";
import { AppText } from "../components/AppText";

interface ReminderPermissionModalProps {
  visible:  boolean;
  onAllow:  () => void;
  onNotNow: () => void;
}

export function ReminderPermissionModal({
  visible,
  onAllow,
  onNotNow,
}: ReminderPermissionModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onNotNow}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconBox}>
            <Bell size={26} color={theme.colors.accent} strokeWidth={1.75} />
          </View>
          <AppText variant="title" style={styles.title}>
            Daily gym reminder
          </AppText>
          <AppText variant="body" color={theme.colors.textMuted} style={styles.body}>
            Forge will send one reminder a day with your real streak numbers. No spam.
          </AppText>
          <View style={styles.actions}>
            <Pressable style={styles.secondaryBtn} onPress={onNotNow}>
              <AppText variant="bodySemiBold" color={theme.colors.textMuted}>
                Not now
              </AppText>
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={onAllow}>
              <AppText variant="bodySemiBold" color={theme.colors.background}>
                Allow
              </AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex:              1,
    alignItems:        "center",
    justifyContent:    "center",
    paddingHorizontal: theme.screenPadding,
    backgroundColor:   "rgba(0, 0, 0, 0.72)",
  },
  card: {
    width:           "100%",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         24,
    alignItems:      "center",
    gap:             12,
  },
  iconBox: {
    width:           56,
    height:          56,
    borderRadius:    20,
    backgroundColor: theme.colors.accentSoft,
    borderWidth:     1,
    borderColor:     theme.colors.accentGlow,
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    4,
  },
  title: {
    textAlign: "center",
  },
  body: {
    textAlign:  "center",
    lineHeight: 22,
  },
  actions: {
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
  primaryBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.accent,
    alignItems:      "center",
  },
});
