import React from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { CheckCircle } from "lucide-react-native";
import * as Haptics from "expo-haptics";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Card } from "../../src/components/Card";
import { Avatar } from "../../src/components/Avatar";
import { SecondaryButton } from "../../src/components/SecondaryButton";
import { firstName, timeGreeting } from "../../src/lib/utils";

export default function HomeScreen() {
  const { user, signOut } = useAuth();

  const handleSignOut = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await signOut();
    router.replace("/(auth)/login");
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

      {/* ── Setup complete card ─────────────────────────────────────────── */}
      <View style={styles.cardWrapper}>
        <Card>
          <View style={styles.cardRow}>
            <View style={styles.checkCircle}>
              <CheckCircle
                size={22}
                color={theme.colors.success}
                strokeWidth={1.75}
              />
            </View>
            <View style={styles.cardText}>
              <AppText variant="bodySemiBold">Phase 1 · Backend live</AppText>
              <AppText variant="caption" style={styles.cardSub}>
                Auth, schema and API are ready.{"\n"}
                Check-in screen arrives in Phase 3.
              </AppText>
            </View>
          </View>
        </Card>
      </View>

      {/* ── Spacer ──────────────────────────────────────────────────────── */}
      <View style={{ flex: 1 }} />

      {/* ── Log out ─────────────────────────────────────────────────────── */}
      <View style={styles.footer}>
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
    marginBottom:   32,
  },
  nameText: {
    marginTop: 2,
  },
  cardWrapper: {
    gap: 12,
  },
  cardRow: {
    flexDirection: "row",
    alignItems:    "flex-start",
    gap:           14,
  },
  checkCircle: {
    width:           40,
    height:          40,
    borderRadius:    20,
    backgroundColor: "rgba(61, 220, 151, 0.12)",
    alignItems:      "center",
    justifyContent:  "center",
    flexShrink:      0,
  },
  cardText: {
    flex: 1,
    gap:  4,
  },
  cardSub: {
    lineHeight: 18,
  },
  footer: {
    gap:          12,
    paddingBottom: 8,
  },
  footerNote: {
    textAlign: "center",
  },
});

