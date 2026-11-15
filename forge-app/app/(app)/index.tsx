import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { MapPin } from "lucide-react-native";
import * as Haptics from "expo-haptics";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Card } from "../../src/components/Card";
import { Avatar } from "../../src/components/Avatar";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { SecondaryButton } from "../../src/components/SecondaryButton";
import { api, ApiError } from "../../src/api/client";
import { firstName, timeGreeting } from "../../src/lib/utils";
import type { GymHabit } from "../../src/types/api";

export default function HomeScreen() {
  const { user, signOut } = useAuth();
  const [gymHabit,     setGymHabit]     = useState<GymHabit | null>(null);
  const [habitLoading, setHabitLoading] = useState(true);

  // Load gym habit on mount so we know if location is set
  useEffect(() => {
    void (async () => {
      try {
        const h = await api.get<GymHabit>("/api/v1/habits/gym");
        setGymHabit(h);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setGymHabit(null);
        }
      } finally {
        setHabitLoading(false);
      }
    })();
  }, []);

  const handleSignOut = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await signOut();
    router.replace("/(auth)/login");
  };

  const handleCheckin = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/(app)/checkin");
  };

  const handleSetLocation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/(app)/set-gym-location");
  };

  return (
    <Screen padding>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View>
          <AppText variant="captionMedium" color={theme.colors.textFaint}>
            {timeGreeting()},
          </AppText>
          <AppText variant="titleLg" style={styles.nameText}>
            {firstName(user?.name)}
          </AppText>
        </View>
        <Avatar uri={user?.avatarUrl} name={user?.name} size={44} />
      </View>

      {/* ── Gym location notice (if not set) ─────────────────────────── */}
      {!habitLoading && gymHabit && !gymHabit.hasLocation && (
        <Card style={styles.locationCard}>
          <View style={styles.locationRow}>
            <View style={styles.locationIcon}>
              <MapPin size={20} color={theme.colors.accent} strokeWidth={1.75} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <AppText variant="bodySemiBold">Set your gym location</AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                Stand inside your gym and save your location to unlock check-ins.
              </AppText>
            </View>
          </View>
          <SecondaryButton onPress={handleSetLocation} style={styles.locationBtn}>
            Set Location
          </SecondaryButton>
        </Card>
      )}

      {/* ── Spacer ───────────────────────────────────────────────────── */}
      <View style={{ flex: 1 }} />

      {/* ── Phase 3 placeholder streak block ─────────────────────────── */}
      <View style={styles.streakPlaceholder}>
        <AppText variant="heading" style={styles.streakNumber}>—</AppText>
        <AppText variant="body" color={theme.colors.textMuted}>
          streak · full UI in Phase 4
        </AppText>
      </View>

      <View style={{ flex: 1 }} />

      {/* ── Action buttons ─────────────────────────────────────────── */}
      <View style={styles.footer}>
        <PrimaryButton onPress={handleCheckin} loading={habitLoading}>
          Check In Today
        </PrimaryButton>

        <SecondaryButton onPress={handleSetLocation}>
          {gymHabit?.hasLocation ? "Update Gym Location" : "Set Gym Location"}
        </SecondaryButton>

        <SecondaryButton onPress={() => void handleSignOut()}>
          Log out
        </SecondaryButton>

        <AppText variant="caption" style={styles.footerNote}>
          Signed in as {user?.email}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    paddingTop:     8,
    marginBottom:   24,
  },
  nameText: {
    marginTop: 2,
  },
  locationCard: {
    gap: 12,
  },
  locationRow: {
    flexDirection: "row",
    alignItems:    "flex-start",
    gap:           12,
  },
  locationIcon: {
    width:           36,
    height:          36,
    borderRadius:    12,
    backgroundColor: theme.colors.accentSoft,
    alignItems:      "center",
    justifyContent:  "center",
    flexShrink:      0,
  },
  locationBtn: {
    marginTop: 4,
  },
  streakPlaceholder: {
    alignItems: "center",
    gap:        8,
  },
  streakNumber: {
    fontSize:    88,
    color:       theme.colors.textFaint,
    lineHeight:  96,
  },
  footer: {
    gap:          10,
    paddingBottom: 8,
  },
  footerNote: {
    textAlign: "center",
    color:     theme.colors.textFaint,
  },
});
