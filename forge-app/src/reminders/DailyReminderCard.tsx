/**
 * DailyReminderCard — Profile settings card for Forge v1.3 reminders.
 * Reuses Part A (reminderService, buildReminderContent) without rewriting it.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import * as Notifications from "expo-notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, CalendarCheck2, ChevronRight, Clock, FlaskConical } from "lucide-react-native";

import { api } from "../api/client";
import { AppText } from "../components/AppText";
import { fetchStats } from "../hooks/useStats";
import { queryKeys } from "../lib/queryClient";
import { theme } from "../theme";
import type { BadgesResponse, GymHabit, GymSummary, StatsResponse } from "../types/api";
import { buildReminderContent } from "./buildReminderContent";
import { buildWeeklySummaryContent } from "./buildWeeklySummaryContent";
import { ReminderPermissionModal } from "./ReminderPermissionModal";
import { formatTime12h, ReminderTimeSheet } from "./ReminderTimeSheet";
import {
  buildReminderSnapshot,
  DEFAULT_REMINDER_SETTINGS,
  ensureReminderChannel,
  loadReminderSettings,
  REMINDER_CHANNEL_ID,
  requestNotificationPermission,
  saveReminderSettings,
  syncReminders,
  type ReminderSettings,
} from "./reminderService";

interface DailyReminderCardProps {
  habit?: GymHabit | null;
}

export function DailyReminderCard({ habit }: DailyReminderCardProps) {
  const queryClient = useQueryClient();

  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });

  const badgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.stats,
    queryFn:  fetchStats,
  });

  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [permState, setPermState] = useState<{ granted: boolean; canAskAgain: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPermModal, setShowPermModal] = useState(false);
  const [showTimeSheet, setShowTimeSheet] = useState(false);

  const refreshState = useCallback(async () => {
    try {
      const [loaded, perm] = await Promise.all([
        loadReminderSettings(),
        Notifications.getPermissionsAsync(),
      ]);
      setSettings(loaded);
      setPermState({ granted: perm.granted, canAskAgain: perm.canAskAgain });
    } catch (err) {
      console.warn("[reminders] failed to load card state:", String(err));
    }
  }, []);

  useEffect(() => {
    void refreshState();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refreshState();
    });
    return () => sub.remove();
  }, [refreshState]);

  const summary = summaryQuery.data;
  const badges = badgesQuery.data;
  const stats = statsQuery.data;

  const getCurrentSnapshot = useCallback(() => {
    return buildReminderSnapshot(
      summary ?? queryClient.getQueryData<GymSummary>(queryKeys.summary),
      badges ?? queryClient.getQueryData<BadgesResponse>(queryKeys.badges),
      habit ?? queryClient.getQueryData<GymHabit>(queryKeys.habitGym),
      stats ?? queryClient.getQueryData<StatsResponse>(queryKeys.stats),
    );
  }, [summary, badges, habit, stats, queryClient]);

  const previewContent = useMemo(
    () =>
      buildReminderContent({
        streak:           summary?.currentStreak,
        bestStreak:       summary?.bestStreak,
        todayMissOutcome: summary?.todayMissOutcome,
        graceRemaining:   summary?.graceRemainingThisMonth,
        nextMilestone:    badges?.nextMilestone ?? summary?.nextMilestone?.target ?? null,
        daysToNext:       badges?.daysToNext ?? summary?.nextMilestone?.daysToGo ?? null,
        certain:          Boolean(summary),
      }),
    [summary, badges],
  );

  const isPermanentlyBlocked = permState !== null && !permState.granted && !permState.canAskAgain;
  const effectiveEnabled = settings.enabled && (permState?.granted ?? true);
  const effectiveWeeklyEnabled = effectiveEnabled && settings.weeklySummaryEnabled;

  const applySettings = async (next: ReminderSettings) => {
    setSettings(next);
    setSaving(true);
    try {
      await saveReminderSettings(next);
      await syncReminders(getCurrentSnapshot(), { force: true });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (nextValue: boolean) => {
    if (!nextValue) {
      await applySettings({ ...settings, enabled: false });
      return;
    }

    try {
      const perm = await Notifications.getPermissionsAsync();
      setPermState({ granted: perm.granted, canAskAgain: perm.canAskAgain });

      if (perm.granted) {
        await applySettings({ ...settings, enabled: true });
        return;
      }

      if (!perm.canAskAgain) {
        return;
      }

      // Show short in-app explanation before the system dialog
      setShowPermModal(true);
    } catch (err) {
      console.warn("[reminders] toggle error:", String(err));
    }
  };

  const handlePermissionAllow = async () => {
    setShowPermModal(false);
    const granted = await requestNotificationPermission();
    const updated = await Notifications.getPermissionsAsync();
    setPermState({ granted: updated.granted, canAskAgain: updated.canAskAgain });

    if (granted) {
      await applySettings({ ...settings, enabled: true });
    }
  };

  const handleSaveTime = async (nextTime: { hour: number; minute: number }) => {
    setShowTimeSheet(false);
    await applySettings({ ...settings, hour: nextTime.hour, minute: nextTime.minute });
  };

  const handleWeeklyToggle = async (nextValue: boolean) => {
    await applySettings({ ...settings, weeklySummaryEnabled: nextValue });
  };

  const handleSendWeeklyDevTest = async () => {
    try {
      await ensureReminderChannel();
      const granted = await requestNotificationPermission();
      const updated = await Notifications.getPermissionsAsync();
      setPermState({ granted: updated.granted, canAskAgain: updated.canAskAgain });
      if (!granted) return;

      const s = stats ?? queryClient.getQueryData<StatsResponse>(queryKeys.stats);
      const content = buildWeeklySummaryContent({
        done:       s?.thisWeek.done ?? 0,
        scheduled:  s?.thisWeek.scheduled ?? 0,
        streak:     s?.currentStreak ?? summary?.currentStreak ?? 0,
        bestStreak: s?.bestStreak ?? summary?.bestStreak ?? 0,
      });

      await Notifications.scheduleNotificationAsync({
        identifier: "forge-dev-weekly-test",
        content: {
          title: content.title,
          body:  content.body,
          sound: true,
        },
        trigger: {
          type:      Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds:   5,
          repeats:   false,
          channelId: REMINDER_CHANNEL_ID,
        },
      });
      Alert.alert("Scheduled", "Weekly summary test notification will arrive in 5 seconds.");
    } catch (err) {
      console.warn("[reminders] dev weekly test notification failed:", String(err));
    }
  };

  const openPhoneSettings = () => {
    void Linking.openSettings().catch((err) => {
      console.warn("[reminders] openSettings failed:", String(err));
    });
  };

  // DEV-only test notification (never cancels or alters scheduled reminders)
  const handleSendDevTest = async () => {
    try {
      await ensureReminderChannel();
      const granted = await requestNotificationPermission();
      const updated = await Notifications.getPermissionsAsync();
      setPermState({ granted: updated.granted, canAskAgain: updated.canAskAgain });
      if (!granted) return;

      await Notifications.scheduleNotificationAsync({
        identifier: "forge-dev-test",
        content: {
          title: previewContent.title,
          body:  previewContent.body,
          sound: true,
        },
        trigger: {
          type:      Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds:   5,
          repeats:   false,
          channelId: REMINDER_CHANNEL_ID,
        },
      });
      Alert.alert("Scheduled", "Test notification will arrive in 5 seconds.");
    } catch (err) {
      console.warn("[reminders] dev test notification failed:", String(err));
    }
  };

  return (
    <>
      <View style={styles.card}>
        {/* Toggle row */}
        <View style={styles.row}>
          {effectiveEnabled ? (
            <Bell size={18} color={theme.colors.accent} strokeWidth={1.75} />
          ) : (
            <BellOff size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          )}
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">Daily reminder</AppText>
            <AppText variant="caption" color={theme.colors.textMuted}>
              {effectiveEnabled ? "Active" : "Off"}
            </AppText>
          </View>
          {saving ? (
            <ActivityIndicator size="small" color={theme.colors.accent} />
          ) : (
            <Switch
              value={isPermanentlyBlocked ? false : effectiveEnabled}
              onValueChange={(v) => void handleToggle(v)}
              trackColor={{ false: theme.colors.surfaceRaised, true: theme.colors.accent }}
              thumbColor={theme.colors.text}
              ios_backgroundColor={theme.colors.surfaceRaised}
            />
          )}
        </View>

        {/* Blocked permission hint */}
        {isPermanentlyBlocked && (
          <>
            <View style={styles.divider} />
            <View style={styles.blockedWrap}>
              <AppText variant="caption" color={theme.colors.danger} style={styles.blockedText}>
                Notifications are blocked. Enable them in phone Settings
              </AppText>
              <Pressable style={styles.settingsBtn} onPress={openPhoneSettings}>
                <AppText variant="captionMedium" color={theme.colors.accent}>
                  Open Settings
                </AppText>
              </Pressable>
            </View>
          </>
        )}

        {/* Time row (opens bottom sheet) */}
        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => setShowTimeSheet(true)}>
          <Clock size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">Reminder time</AppText>
          </View>
          <AppText variant="bodyMedium" color={theme.colors.text}>
            {formatTime12h(settings.hour, settings.minute)}
          </AppText>
          <ChevronRight size={16} color={theme.colors.textFaint} strokeWidth={1.75} />
        </Pressable>

        {/* Live preview & caption */}
        <View style={styles.divider} />
        <View style={styles.metaWrap}>
          <AppText variant="caption" color={theme.colors.textMuted} style={styles.previewLine}>
            Tonight you will get: {previewContent.title} - {previewContent.body}
          </AppText>
          <AppText variant="caption" color={theme.colors.textFaint} style={styles.caption}>
            Reminders are skipped on your rest day and once you have checked in.
          </AppText>
        </View>

        {/* DEV-only test notification */}
        {__DEV__ && (
          <>
            <View style={styles.divider} />
            <Pressable style={styles.devBtn} onPress={() => void handleSendDevTest()}>
              <FlaskConical size={15} color={theme.colors.accent} strokeWidth={1.75} />
              <AppText variant="captionMedium" color={theme.colors.accent}>
                Send test notification in 5 seconds
              </AppText>
            </Pressable>
          </>
        )}
      </View>

      {/* Weekly summary toggle card */}
      <View style={[styles.card, styles.weeklyCard]}>
        <View style={styles.row}>
          <CalendarCheck2
            size={18}
            color={effectiveWeeklyEnabled ? theme.colors.success : theme.colors.textMuted}
            strokeWidth={1.75}
          />
          <View style={styles.rowText}>
            <AppText variant="bodyMedium">Weekly summary</AppText>
            <AppText variant="caption" color={theme.colors.textMuted}>
              {effectiveWeeklyEnabled
                ? "Sundays at 9:00 AM"
                : effectiveEnabled
                  ? "Off"
                  : "Turn on Daily reminder to enable"}
            </AppText>
          </View>
          <Switch
            value={effectiveEnabled && settings.weeklySummaryEnabled}
            disabled={!effectiveEnabled || isPermanentlyBlocked || saving}
            onValueChange={(v) => void handleWeeklyToggle(v)}
            trackColor={{ false: theme.colors.surfaceRaised, true: theme.colors.success }}
            thumbColor={theme.colors.text}
            ios_backgroundColor={theme.colors.surfaceRaised}
          />
        </View>
        {__DEV__ && (
          <>
            <View style={styles.divider} />
            <Pressable style={styles.devBtn} onPress={() => void handleSendWeeklyDevTest()}>
              <FlaskConical size={15} color={theme.colors.success} strokeWidth={1.75} />
              <AppText variant="captionMedium" color={theme.colors.success}>
                Send test weekly summary in 5 seconds
              </AppText>
            </Pressable>
          </>
        )}
      </View>

      <ReminderPermissionModal
        visible={showPermModal}
        onAllow={() => void handlePermissionAllow()}
        onNotNow={() => setShowPermModal(false)}
      />

      <ReminderTimeSheet
        visible={showTimeSheet}
        hour={settings.hour}
        minute={settings.minute}
        onSave={(t) => void handleSaveTime(t)}
        onCancel={() => setShowTimeSheet(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    overflow:        "hidden",
  },
  weeklyCard: {
    marginTop: 12,
  },
  divider: {
    height:           1,
    backgroundColor:  theme.colors.border,
    marginHorizontal: 16,
  },
  row: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               12,
    paddingVertical:   14,
    paddingHorizontal: 16,
  },
  rowText: {
    flex: 1,
    gap:  2,
  },
  blockedWrap: {
    paddingHorizontal: 16,
    paddingVertical:   12,
    gap:               10,
  },
  blockedText: {
    lineHeight: 18,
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
  metaWrap: {
    paddingHorizontal: 16,
    paddingVertical:   12,
    gap:               6,
  },
  previewLine: {
    lineHeight: 18,
  },
  caption: {
    lineHeight: 17,
  },
  devBtn: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "center",
    gap:               8,
    paddingVertical:   12,
    paddingHorizontal: 16,
  },
});
