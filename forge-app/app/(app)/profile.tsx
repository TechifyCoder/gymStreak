/**
 * Profile tab — avatar, gym location, reminders, app info, sign out.
 *
 * Route: app/(app)/profile.tsx
 */
"use client";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
  Image,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
  Award,
  LogOut,
  MapPin,
  Bell,
  BellOff,
  Info,
  ChevronRight,
  Clock,
} from "lucide-react-native";

import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";
import { CacheStatusBanner } from "../../src/components/CacheStatusBanner";
import { useAuth } from "../../src/auth/AuthContext";
import { api } from "../../src/api/client";
import { useSlowLoading } from "../../src/hooks/useSlowLoading";
import { queryKeys, APP_VERSION } from "../../src/lib/queryClient";
import type { GymHabit } from "../../src/types/api";
import {
  loadReminderSettings,
  saveReminderSettings,
  scheduleReminder,
  cancelReminder,
  requestNotificationPermission,
  type ReminderSettings,
} from "../../src/lib/notifications";

// ─── Hour options shown as chips ──────────────────────────────────────────────

const HOUR_OPTIONS = [6, 7, 8, 9, 10, 17, 18, 19, 20, 21];
const MINUTE_OPTIONS = [0, 15, 30, 45];

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const isRestoring = useIsRestoring();

  // ── Gym habit (cached via react-query) ──────────────────────────────────────
  const habitQuery = useQuery({
    queryKey: queryKeys.habitGym,
    queryFn: () => api.get<GymHabit>("/api/v1/habits/gym"),
  });
  const habit = habitQuery.data;
  const hasCachedHabit = habit != null;
  const habitLoading = !hasCachedHabit && (isRestoring || habitQuery.isFetching || !habitQuery.isError);
  const habitError = !hasCachedHabit && !isRestoring && habitQuery.isError && !habitQuery.isFetching;
  const isSlowHabit = useSlowLoading(habitLoading, 5_000);

  // ── Reminders ───────────────────────────────────────────────────────────────
  const [reminder, setReminder] = useState<ReminderSettings>({ enabled: false, hour: 18, minute: 0 });
  const [savingRemind, setSavingRemind] = useState(false);

  // ── Load reminder settings on mount ─────────────────────────────────────────
  useEffect(() => {
    void loadReminder();
  }, []);

  const loadReminder = async () => {
    const s = await loadReminderSettings();
    setReminder(s);
  };

  // ── Reminder toggle ─────────────────────────────────────────────────────────
  const handleReminderToggle = async (val: boolean) => {
    if (val) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert(
          "Notifications blocked",
          "Open Settings and allow notifications for Forge, then try again.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => void Linking.openSettings() },
          ],
        );
        return;
      }
    }
    const next = { ...reminder, enabled: val };
    setReminder(next);
    setSavingRemind(true);
    try {
      await saveReminderSettings(next);
      if (val) {
        await scheduleReminder(next);
      } else {
        await cancelReminder();
      }
    } finally {
      setSavingRemind(false);
    }
  };

  // ── Reminder time change ────────────────────────────────────────────────────
  const handleHourSelect = async (h: number) => {
    const next = { ...reminder, hour: h };
    setReminder(next);
    await saveReminderSettings(next);
    if (next.enabled) await scheduleReminder(next);
  };

  const handleMinuteSelect = async (m: number) => {
    const next = { ...reminder, minute: m };
    setReminder(next);
    await saveReminderSettings(next);
    if (next.enabled) await scheduleReminder(next);
  };

  // ── Sign out ────────────────────────────────────────────────────────────────
  const signOutScale = useSharedValue(1);
  const signOutStyle = useAnimatedStyle(() => ({
    transform: [{ scale: signOutScale.value }],
  }));

  const handleSignOut = useCallback(() => {
    Alert.alert(
      "Sign out?",
      "Your streak and check-ins are saved. You can sign back in with the same Google account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          style: "destructive",
          onPress: async () => {
            await signOut();
            router.replace("/(auth)/login");
          },
        },
      ],
    );
  }, [signOut]);

  const pressSignOut = () => {
    signOutScale.value = withSequence(
      withTiming(0.96, { duration: 80 }),
      withTiming(1, { duration: 120 }),
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    handleSignOut();
  };

  // ── Location summary ────────────────────────────────────────────────────────
  const locationText = (() => {
    if (habitLoading) return "Loading…";
    if (habitError || !habit) return "Could not load";
    if (!habit.hasLocation) return "Not set";
    const lat = habit.locationLat?.toFixed(4) ?? "?";
    const lng = habit.locationLng?.toFixed(4) ?? "?";
    return `${lat}, ${lng}  ·  r ${habit.radiusM}m`;
  })();

  // ── Avatar initials ─────────────────────────────────────────────────────────
  const initials = (user?.name ?? user?.email ?? "?")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      {/* ── Avatar + name ───────────────────────────────────────────────────── */}
      <View style={styles.avatarSection}>
        {user?.avatarUrl ? (
          <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarFallback}>
            <AppText style={styles.avatarInitials}>{initials}</AppText>
          </View>
        )}
        <AppText style={styles.name}>{user?.name ?? "—"}</AppText>
        <AppText style={styles.email}>{user?.email ?? "—"}</AppText>
      </View>

      {/* ── Gym location ────────────────────────────────────────────────────── */}
      <SectionLabel text="GYM LOCATION" />
      {hasCachedHabit && (
        <CacheStatusBanner
          isFetching={habitQuery.isFetching}
          isError={habitQuery.isError}
        />
      )}
      <Card>
        <View style={styles.row}>
          <MapPin size={18} color={theme.colors.accent} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>Saved location</AppText>
            <AppText style={styles.rowSub}>{locationText}</AppText>
            {habitLoading && isSlowHabit && (
              <AppText style={styles.rowSub}>
                Waking up the server. The first open after a break can take up to a minute.
              </AppText>
            )}
          </View>
          {habitError && (
            <Pressable onPress={() => void habitQuery.refetch()} hitSlop={8}>
              <AppText variant="captionMedium" color={theme.colors.accent}>Retry</AppText>
            </Pressable>
          )}
        </View>
        <Divider />
        <Pressable
          style={styles.row}
          onPress={() => router.push("/(app)/set-gym-location")}
        >
          <MapPin size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>
              {habit?.hasLocation ? "Change location" : "Set gym location"}
            </AppText>
          </View>
          <ChevronRight size={16} color={theme.colors.textFaint} strokeWidth={1.75} />
        </Pressable>
      </Card>

      {/* ── Reminders ───────────────────────────────────────────────────────── */}
      <SectionLabel text="DAILY REMINDER" />
      <Card>
        {/* Toggle */}
        <View style={styles.row}>
          {reminder.enabled
            ? <Bell size={18} color={theme.colors.accent} strokeWidth={1.75} />
            : <BellOff size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          }
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>Gym reminder</AppText>
            <AppText style={styles.rowSub}>Mon–Sat, skips Sunday</AppText>
          </View>
          {savingRemind
            ? <ActivityIndicator size="small" color={theme.colors.accent} />
            : (
              <Switch
                value={reminder.enabled}
                onValueChange={(v) => void handleReminderToggle(v)}
                trackColor={{ false: theme.colors.surfaceRaised, true: theme.colors.accent }}
                thumbColor="#fff"
                ios_backgroundColor={theme.colors.surfaceRaised}
              />
            )
          }
        </View>

        {/* Time picker — only when enabled */}
        {reminder.enabled && (
          <>
            <Divider />
            <View style={styles.timeSection}>
              <View style={styles.timeLabelRow}>
                <Clock size={14} color={theme.colors.textMuted} strokeWidth={1.75} />
                <AppText style={styles.timeLabelText}>
                  {pad(reminder.hour)}:{pad(reminder.minute)}
                </AppText>
              </View>

              {/* Hour chips */}
              <AppText style={styles.chipGroupLabel}>Hour</AppText>
              <View style={styles.chips}>
                {HOUR_OPTIONS.map((h) => (
                  <Pressable
                    key={h}
                    style={[styles.chip, reminder.hour === h && styles.chipActive]}
                    onPress={() => void handleHourSelect(h)}
                  >
                    <AppText
                      style={[
                        styles.chipText,
                        reminder.hour === h && styles.chipTextActive,
                      ]}
                    >
                      {pad(h)}
                    </AppText>
                  </Pressable>
                ))}
              </View>

              {/* Minute chips */}
              <AppText style={styles.chipGroupLabel}>Minute</AppText>
              <View style={styles.chips}>
                {MINUTE_OPTIONS.map((m) => (
                  <Pressable
                    key={m}
                    style={[styles.chip, reminder.minute === m && styles.chipActive]}
                    onPress={() => void handleMinuteSelect(m)}
                  >
                    <AppText
                      style={[
                        styles.chipText,
                        reminder.minute === m && styles.chipTextActive,
                      ]}
                    >
                      :{pad(m)}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        )}
      </Card>

      {/* ── Badges ──────────────────────────────────────────────────────────── */}
      <SectionLabel text="ACHIEVEMENTS" />
      <Card>
        <Pressable
          style={styles.row}
          onPress={() => router.push("/(app)/badges")}
        >
          <Award size={18} color={theme.colors.badgeSapphire} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>Badges</AppText>
            <AppText style={styles.rowSub}>View earned and locked streak badges</AppText>
          </View>
          <ChevronRight size={16} color={theme.colors.textFaint} strokeWidth={1.75} />
        </Pressable>
      </Card>

      {/* ── App info ────────────────────────────────────────────────────────── */}
      <SectionLabel text="APP" />
      <Card>
        <View style={styles.row}>
          <Info size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>Version</AppText>
          </View>
          <AppText style={styles.rowSub}>{APP_VERSION}</AppText>
        </View>
      </Card>

      {/* ── Sign out ─────────────────────────────────────────────────────────── */}
      <View style={styles.signOutWrap}>
        <Animated.View style={signOutStyle}>
          <Pressable style={styles.signOutBtn} onPress={pressSignOut}>
            <LogOut size={16} color={theme.colors.danger} strokeWidth={1.75} />
            <AppText style={styles.signOutText}>Sign out</AppText>
          </Pressable>
        </Animated.View>
      </View>

      <View style={styles.bottomPad} />
    </ScrollView>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionLabel({ text }: { text: string }) {
  return (
    <AppText style={styles.sectionLabel}>{text}</AppText>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function Divider() {
  return <View style={styles.divider} />;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const { colors, fonts, fontSize, spacing, radius } = theme;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },

  // Avatar
  avatarSection: {
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 28,
    gap: 6,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    marginBottom: 4,
  },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  avatarInitials: {
    fontFamily: fonts.heading,
    fontSize: 26,
    color: colors.accent,
  },
  name: {
    fontFamily: fonts.heading,
    fontSize: fontSize.bodyLg,
    color: colors.text,
  },
  email: {
    fontFamily: fonts.body,
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },

  // Section label
  sectionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.textFaint,
    letterSpacing: 1.2,
    marginBottom: 8,
    marginTop: 20,
    marginLeft: 4,
  },

  // Card
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: 16,
  },

  // Row
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSize.body,
    color: colors.text,
  },
  rowSub: {
    fontFamily: fonts.body,
    fontSize: fontSize.captionLg,
    color: colors.textMuted,
  },

  // Time picker
  timeSection: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 10,
    gap: 8,
  },
  timeLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  timeLabelText: {
    fontFamily: fonts.heading,
    fontSize: 22,
    color: colors.text,
  },
  chipGroupLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.textFaint,
    letterSpacing: 0.8,
    marginTop: 4,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: spacing.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSize.captionLg,
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.accent,
  },

  // Sign out
  signOutWrap: {
    marginTop: 28,
    alignItems: "center",
  },
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "rgba(255,92,92,0.25)",
    backgroundColor: "rgba(255,92,92,0.08)",
  },
  signOutText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSize.body,
    color: colors.danger,
  },

  bottomPad: {
    height: 32,
  },
});
