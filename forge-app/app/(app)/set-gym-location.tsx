"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { MapPin, CheckCircle } from "lucide-react-native";

import { theme } from "../../src/theme";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { SecondaryButton } from "../../src/components/SecondaryButton";
import { Card } from "../../src/components/Card";
import { api, ApiError } from "../../src/api/client";
import { queryKeys } from "../../src/lib/queryClient";
import type { GymHabit } from "../../src/types/api";

// ─── Accuracy quality ─────────────────────────────────────────────────────────

type AccuracyQuality = "good" | "ok" | "poor";

function getQuality(accuracyM: number): AccuracyQuality {
  if (accuracyM < 25) return "good";
  if (accuracyM < 60) return "ok";
  return "poor";
}

const QUALITY_LABEL: Record<AccuracyQuality, string> = {
  good: "Good",
  ok:   "OK",
  poor: "Poor",
};

const QUALITY_COLOR: Record<AccuracyQuality, string> = {
  good: theme.colors.success,
  ok:   theme.colors.accent,
  poor: theme.colors.danger,
};

// ─── Radius options ───────────────────────────────────────────────────────────

const RADIUS_OPTIONS = [100, 150, 250] as const;

// ─── Screen ───────────────────────────────────────────────────────────────────

type Phase = "permission" | "locating" | "ready" | "saving" | "done" | "error";

export default function SetGymLocationScreen() {
  const queryClient = useQueryClient();
  const [phase,       setPhase]       = useState<Phase>("permission");
  const [errorMsg,    setErrorMsg]    = useState<string | null>(null);
  const [coords,      setCoords]      = useState<{ lat: number; lng: number; accuracyM: number } | null>(null);
  const [radiusM,     setRadiusM]     = useState<number>(150);
  const [permGranted, setPermGranted] = useState(false);

  // Entrance animation
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 600, delay: 50,  useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 600, delay: 50,  useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  // ── Request permission ───────────────────────────────────────────────────────
  const requestPermission = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      setPhase("error");
      setErrorMsg("Location permission denied. Please enable it in Settings.");
      return;
    }
    setPermGranted(true);
    setPhase("locating");
    startLocating();
  };

  // ── Start watching position ──────────────────────────────────────────────────
  const startLocating = () => {
    setPhase("locating");
    void (async () => {
      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });
        setCoords({
          lat:       loc.coords.latitude,
          lng:       loc.coords.longitude,
          accuracyM: loc.coords.accuracy ?? 999,
        });
        setPhase("ready");
      } catch {
        setPhase("error");
        setErrorMsg("Could not get your location. Make sure Location Services are on.");
      }
    })();
  };

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!coords) return;
    setPhase("saving");
    try {
      await api.put<GymHabit>("/api/v1/habits/gym/location", {
        lat:     coords.lat,
        lng:     coords.lng,
        radiusM,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.habitGym });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPhase("done");
      setTimeout(() => router.replace("/(app)/"), 1_200);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to save. Please try again.";
      setErrorMsg(msg);
      setPhase("error");
    }
  };

  const quality = coords ? getQuality(coords.accuracyM) : null;
  const canSave = quality !== null && quality !== "poor" && phase === "ready";

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <Screen padding>
      <Animated.View style={[{ flex: 1 }, { opacity, transform: [{ translateY }] }]}>

        {/* Header */}
        <View style={styles.iconRow}>
          <View style={styles.iconBox}>
            <MapPin size={28} color={theme.colors.accent} strokeWidth={1.75} />
          </View>
        </View>
        <AppText variant="heading" style={styles.title}>Set Gym Location</AppText>
        <AppText variant="body" color={theme.colors.textMuted} style={styles.subtitle}>
          Stand inside your gym, then tap Save. Your location is only used to verify check-ins.
        </AppText>

        {/* Permission prompt */}
        {phase === "permission" && (
          <View style={styles.section}>
            <Card>
              <AppText variant="bodySemiBold" style={styles.cardTitle}>Location access needed</AppText>
              <AppText variant="body" color={theme.colors.textMuted} style={styles.cardBody}>
                Forge needs your foreground location to record where your gym is. It is never shared.
              </AppText>
            </Card>
            <View style={styles.btnRow}>
              <PrimaryButton onPress={() => void requestPermission()}>
                Allow Location
              </PrimaryButton>
            </View>
          </View>
        )}

        {/* Locating spinner */}
        {phase === "locating" && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.accent} />
            <AppText variant="body" color={theme.colors.textMuted} style={styles.loadingText}>
              Getting your position…
            </AppText>
          </View>
        )}

        {/* Ready — show accuracy + radius + save */}
        {(phase === "ready" || phase === "saving") && coords && (
          <View style={styles.section}>
            {/* Accuracy card */}
            <Card>
              <View style={styles.accuracyRow}>
                <View>
                  <AppText variant="captionMedium" color={theme.colors.textFaint}>GPS Accuracy</AppText>
                  <AppText variant="bodySemiBold" style={{ marginTop: 2 }}>
                    ±{Math.round(coords.accuracyM)} m
                  </AppText>
                </View>
                <View style={[styles.qualityBadge, { borderColor: QUALITY_COLOR[quality!] }]}>
                  <AppText
                    variant="captionMedium"
                    style={{ color: QUALITY_COLOR[quality!] }}
                  >
                    {QUALITY_LABEL[quality!]}
                  </AppText>
                </View>
              </View>
              {quality === "poor" && (
                <AppText variant="caption" color={theme.colors.danger} style={styles.poorHint}>
                  Move to an open area and wait for a better reading before saving.
                </AppText>
              )}
            </Card>

            {/* Radius selector */}
            <AppText variant="captionMedium" color={theme.colors.textFaint} style={styles.sectionLabel}>
              CHECK-IN RADIUS
            </AppText>
            <View style={styles.chipRow}>
              {RADIUS_OPTIONS.map((r) => (
                <Pressable
                  key={r}
                  style={[
                    styles.chip,
                    radiusM === r && styles.chipActive,
                  ]}
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setRadiusM(r);
                  }}
                >
                  <AppText
                    variant="bodySemiBold"
                    style={{ color: radiusM === r ? theme.colors.accent : theme.colors.textMuted }}
                  >
                    {r} m
                  </AppText>
                </Pressable>
              ))}
            </View>

            <View style={styles.btnRow}>
              <PrimaryButton
                onPress={() => void handleSave()}
                loading={phase === "saving"}
                disabled={!canSave}
              >
                Save Location
              </PrimaryButton>
              {permGranted && (
                <SecondaryButton onPress={startLocating} disabled={phase === "saving"}>
                  Refresh
                </SecondaryButton>
              )}
            </View>
          </View>
        )}

        {/* Done */}
        {phase === "done" && (
          <View style={styles.center}>
            <View style={styles.successIcon}>
              <CheckCircle size={40} color={theme.colors.success} strokeWidth={1.5} />
            </View>
            <AppText variant="titleLg" style={styles.loadingText}>Location saved!</AppText>
          </View>
        )}

        {/* Error */}
        {phase === "error" && (
          <View style={styles.section}>
            <Card>
              <AppText variant="bodySemiBold" color={theme.colors.danger} style={styles.cardTitle}>
                Something went wrong
              </AppText>
              <AppText variant="body" color={theme.colors.textMuted} style={styles.cardBody}>
                {errorMsg}
              </AppText>
            </Card>
            <View style={styles.btnRow}>
              <PrimaryButton onPress={() => void requestPermission()}>
                Try Again
              </PrimaryButton>
              <SecondaryButton onPress={() => router.back()}>
                Go Back
              </SecondaryButton>
            </View>
          </View>
        )}

      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  iconRow: {
    marginTop:    16,
    marginBottom: 16,
  },
  iconBox: {
    width:           60,
    height:          60,
    borderRadius:    20,
    backgroundColor: theme.colors.accentSoft,
    borderWidth:     1,
    borderColor:     "rgba(255,122,26,0.22)",
    alignItems:      "center",
    justifyContent:  "center",
  },
  title: {
    fontSize:     28,
    marginBottom: 8,
  },
  subtitle: {
    lineHeight:   22,
    marginBottom: 32,
  },
  section: {
    gap: 16,
  },
  center: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "center",
    gap:            16,
  },
  loadingText: {
    marginTop: 8,
    textAlign: "center",
  },
  cardTitle: {
    marginBottom: 6,
  },
  cardBody: {
    lineHeight: 20,
  },
  accuracyRow: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
  },
  qualityBadge: {
    paddingHorizontal: 10,
    paddingVertical:    4,
    borderRadius:      theme.radius.full,
    borderWidth:       1,
  },
  poorHint: {
    marginTop: 10,
    lineHeight: 18,
  },
  sectionLabel: {
    letterSpacing: 1,
    marginTop:     8,
  },
  chipRow: {
    flexDirection: "row",
    gap:           10,
  },
  chip: {
    flex:              1,
    paddingVertical:   12,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    alignItems:        "center",
  },
  chipActive: {
    borderColor:     theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  btnRow: {
    gap: 10,
  },
  successIcon: {
    width:           80,
    height:          80,
    borderRadius:    40,
    backgroundColor: "rgba(61,220,151,0.12)",
    alignItems:      "center",
    justifyContent:  "center",
  },
});
