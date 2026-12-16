/**
 * Profile tab — avatar, gym location, reminders, app info, sign out.
 *
 * Route: app/(app)/profile.tsx
 */
"use client";
import React, { useCallback, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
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
  BarChart3,
  Calendar,
  LogOut,
  MapPin,
  Info,
  ChevronRight,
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
import { DailyReminderCard } from "../../src/reminders/DailyReminderCard";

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
      {/* ── Top action: History calendar ──────────────────────────────────── */}
      <View style={styles.topRow}>
        <Pressable
          style={styles.calendarBtn}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push("/(app)/history");
          }}
          accessibilityRole="button"
          accessibilityLabel="Open history calendar"
        >
          <Calendar size={20} color={theme.colors.text} strokeWidth={1.75} />
        </Pressable>
      </View>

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
      <DailyReminderCard habit={habit} />

      {/* ── Badges & Stats ──────────────────────────────────────────────────── */}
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
        <Divider />
        <Pressable
          style={styles.row}
          onPress={() => router.push("/(app)/stats")}
        >
          <BarChart3 size={18} color={theme.colors.success} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>Stats</AppText>
            <AppText style={styles.rowSub}>Consistency, insights, and monthly bars</AppText>
          </View>
          <ChevronRight size={16} color={theme.colors.textFaint} strokeWidth={1.75} />
        </Pressable>
        <Divider />
        <Pressable
          style={styles.row}
          onPress={() => router.push("/(app)/history")}
        >
          <Calendar size={18} color={theme.colors.accent} strokeWidth={1.75} />
          <View style={styles.rowText}>
            <AppText style={styles.rowTitle}>History</AppText>
            <AppText style={styles.rowSub}>Gym and Study streak calendar</AppText>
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

const { colors, fonts, fontSize, radius } = theme;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },

  // Top action row
  topRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  calendarBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },

  // Avatar
  avatarSection: {
    alignItems: "center",
    paddingTop: 4,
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
