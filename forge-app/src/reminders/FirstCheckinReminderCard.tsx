/**
 * FirstCheckinReminderCard — one-time gentle prompt shown on the check-in
 * success screen if the user has not yet granted notification permission.
 */
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react-native";

import { theme } from "../theme";
import { AppText } from "../components/AppText";
import { queryKeys } from "../lib/queryClient";
import type { BadgesResponse, GymHabit, GymSummary } from "../types/api";
import {
  buildReminderSnapshot,
  loadReminderSettings,
  requestNotificationPermission,
  saveReminderSettings,
  syncReminders,
} from "./reminderService";

const PROMPTED_KEY = "forge:reminder:promptedAfterCheckin";

export function FirstCheckinReminderCard() {
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const alreadyPrompted = await AsyncStorage.getItem(PROMPTED_KEY);
        if (alreadyPrompted === "1") return;

        const perm = await Notifications.getPermissionsAsync();
        if (perm.granted || perm.canAskAgain === false) return;

        if (active) setVisible(true);
      } catch (err) {
        console.warn("[reminders] first-checkin prompt check failed:", String(err));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!visible) return null;

  const markPrompted = async () => {
    try {
      await AsyncStorage.setItem(PROMPTED_KEY, "1");
    } catch (err) {
      console.warn("[reminders] failed to mark prompt seen:", String(err));
    }
  };

  const handleNotNow = async () => {
    setVisible(false);
    await markPrompted();
  };

  const handleAllow = async () => {
    setVisible(false);
    await markPrompted();

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const current = await loadReminderSettings();
    const next = { ...current, enabled: true };
    await saveReminderSettings(next);

    const snapshot = buildReminderSnapshot(
      queryClient.getQueryData<GymSummary>(queryKeys.summary),
      queryClient.getQueryData<BadgesResponse>(queryKeys.badges),
      queryClient.getQueryData<GymHabit>(queryKeys.habitGym),
    );
    await syncReminders(snapshot, { force: true });
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Bell size={18} color={theme.colors.accent} strokeWidth={1.75} />
        <AppText variant="bodySemiBold">Daily reminder</AppText>
      </View>
      <AppText variant="caption" color={theme.colors.textMuted} style={styles.body}>
        Forge will send one reminder a day with your real streak numbers. No spam.
      </AppText>
      <View style={styles.actions}>
        <Pressable style={styles.secondaryBtn} onPress={() => void handleNotNow()}>
          <AppText variant="captionMedium" color={theme.colors.textMuted}>
            Not now
          </AppText>
        </Pressable>
        <Pressable style={styles.primaryBtn} onPress={() => void handleAllow()}>
          <AppText variant="captionMedium" color={theme.colors.background}>
            Allow
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width:           "100%",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             10,
    marginTop:       20,
  },
  topRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  body: {
    lineHeight: 19,
  },
  actions: {
    flexDirection: "row",
    gap:           10,
    marginTop:     2,
  },
  secondaryBtn: {
    flex:            1,
    paddingVertical: 10,
    borderRadius:    theme.radius.md,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
  },
  primaryBtn: {
    flex:            1,
    paddingVertical: 10,
    borderRadius:    theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems:      "center",
  },
});
