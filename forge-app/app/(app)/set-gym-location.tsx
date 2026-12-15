"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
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

type AccuracyQuality = "good" | "ok" | "poor";

function getQuality(accuracyM: number): AccuracyQuality {
  if (accuracyM < 25) return "good";
  if (accuracyM < 60) return "ok";
  return "poor";
}

const QUALITY_LABEL: Record<AccuracyQuality, string> = {
  good: "Good",
  ok: "OK",
  poor: "Poor",
};

const QUALITY_COLOR: Record<AccuracyQuality, string> = {
  good: theme.colors.success,
  ok: theme.colors.accent,
  poor: theme.colors.danger,
};

const RADIUS_OPTIONS = [100, 150, 250] as const;
const GPS_FIRST_FIX_TIMEOUT_MS = 20_000;

type Phase = "permission" | "locating" | "ready" | "saving" | "done" | "error";
type ErrorKind = "permission" | "services" | "gps" | "save" | null;

export default function SetGymLocationScreen() {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>("permission");
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracyM: number } | null>(null);
  const [radiusM, setRadiusM] = useState<number>(150);
  const [permState, setPermState] = useState<{ granted: boolean; canAskAgain: boolean } | null>(null);

  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const fixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<Phase>(phase);
  const errorKindRef = useRef<ErrorKind>(errorKind);
  const gotFixRef = useRef(false);

  phaseRef.current = phase;
  errorKindRef.current = errorKind;

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 600, delay: 50, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 600, delay: 50, useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  const stopWatching = useCallback(() => {
    if (fixTimerRef.current) {
      clearTimeout(fixTimerRef.current);
      fixTimerRef.current = null;
    }
    if (watchSubRef.current) {
      watchSubRef.current.remove();
      watchSubRef.current = null;
    }
  }, []);

  const startLocating = useCallback(() => {
    stopWatching();
    gotFixRef.current = false;
    setErrorKind(null);
    setErrorMsg(null);
    setPhase("locating");

    void (async () => {
      try {
        let enabled = await Location.hasServicesEnabledAsync();
        if (!enabled && Platform.OS === "android") {
          try {
            await Location.enableNetworkProviderAsync();
          } catch (enableErr) {
            console.warn("[location] enableNetworkProviderAsync dismissed/failed:", String(enableErr));
          }
          enabled = await Location.hasServicesEnabledAsync();
        }
        if (!enabled) {
          setErrorKind("services");
          setErrorMsg("Location Services (GPS) are turned off. Turn them on and tap Try Again.");
          setPhase("error");
          return;
        }

        fixTimerRef.current = setTimeout(() => {
          if (!gotFixRef.current) {
            stopWatching();
            setErrorKind("gps");
            setErrorMsg("Could not get a GPS fix in time. Move near a window or open area and tap Try Again.");
            setPhase("error");
          }
        }, GPS_FIRST_FIX_TIMEOUT_MS);

        const sub = await Location.watchPositionAsync(
          {
            accuracy:         Location.Accuracy.High,
            timeInterval:     1_500,
            distanceInterval: 0,
          },
          (loc) => {
            gotFixRef.current = true;
            if (fixTimerRef.current) {
              clearTimeout(fixTimerRef.current);
              fixTimerRef.current = null;
            }
            setCoords({
              lat:       loc.coords.latitude,
              lng:       loc.coords.longitude,
              accuracyM: loc.coords.accuracy ?? 999,
            });
            setPhase((prev) => (prev === "saving" || prev === "done" ? prev : "ready"));
          },
          (watchErr) => {
            console.warn("[location] watchPositionAsync error:", String(watchErr));
            if (!gotFixRef.current) {
              stopWatching();
              setErrorKind("gps");
              setErrorMsg("Could not get your location. Make sure Location Services are on.");
              setPhase("error");
            }
          },
        );
        watchSubRef.current = sub;
      } catch (err) {
        console.warn("[location] startLocating error:", String(err));
        stopWatching();
        setErrorKind("gps");
        setErrorMsg("Could not get your location. Make sure Location Services are on.");
        setPhase("error");
      }
    })();
  }, [stopWatching]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          const perm = await Location.getForegroundPermissionsAsync();
          console.warn("[location] focus perm:", perm.status, "granted:", perm.granted, "canAskAgain:", perm.canAskAgain);
          setPermState({ granted: perm.granted, canAskAgain: perm.canAskAgain });

          if (perm.granted) {
            startLocating();
          } else if (
            phaseRef.current === "done" ||
            errorKindRef.current === "save" ||
            errorKindRef.current === "gps" ||
            errorKindRef.current === "services"
          ) {
            setErrorKind(null);
            setErrorMsg(null);
            setPhase("permission");
          }
        } catch (err) {
          console.warn("[location] getForegroundPermissionsAsync failed:", String(err));
        }
      })();

      return () => {
        stopWatching();
      };
    }, [startLocating, stopWatching]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      void (async () => {
        try {
          const perm = await Location.getForegroundPermissionsAsync();
          console.warn("[location] foreground perm:", perm.status, "granted:", perm.granted, "canAskAgain:", perm.canAskAgain);
          setPermState({ granted: perm.granted, canAskAgain: perm.canAskAgain });
          if (
            perm.granted &&
            (phaseRef.current === "permission" ||
              (phaseRef.current === "error" && errorKindRef.current === "permission"))
          ) {
            startLocating();
          }
        } catch (err) {
          console.warn("[location] foreground permission check failed:", String(err));
        }
      })();
    });

    return () => sub.remove();
  }, [startLocating]);

  const requestPermission = async () => {
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      setPermState({ granted: existing.granted, canAskAgain: existing.canAskAgain });
      if (existing.granted) {
        startLocating();
        return;
      }

      const perm = await Location.requestForegroundPermissionsAsync();
      console.warn("[location] requestForegroundPermissionsAsync:", perm.status, "granted:", perm.granted, "canAskAgain:", perm.canAskAgain);
      setPermState({ granted: perm.granted, canAskAgain: perm.canAskAgain });
      if (!perm.granted) {
        setErrorKind("permission");
        setErrorMsg(
          perm.canAskAgain
            ? "Location permission is required to save your gym location."
            : "Location permission was denied. Open Settings, allow Location for Forge, then return here.",
        );
        setPhase("error");
        return;
      }
      startLocating();
    } catch (err) {
      console.warn("[location] requestPermission error:", String(err));
      setErrorKind("permission");
      setErrorMsg("Could not request location permission. Please try again.");
      setPhase("error");
    }
  };

  const openSettings = () => {
    void Linking.openSettings().catch((err) => {
      console.warn("[location] openSettings failed:", String(err));
    });
  };

  const handleSave = async () => {
    if (!coords) return;
    stopWatching();
    setPhase("saving");
    setErrorKind(null);
    setErrorMsg(null);
    try {
      await api.put<GymHabit>("/api/v1/habits/gym/location", {
        lat: coords.lat,
        lng: coords.lng,
        radiusM,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.habitGym });
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPhase("done");
      setTimeout(() => router.replace("/(app)/"), 1_200);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to save. Please try again.";
      setErrorKind("save");
      setErrorMsg(msg);
      setPhase("error");
    }
  };

  const quality = coords ? getQuality(coords.accuracyM) : null;
  const canSave = quality !== null && quality !== "poor" && phase === "ready";
  const permPermanentlyDenied = permState?.canAskAgain === false;

  return (
    <Screen padding>
      <Animated.View style={[{ flex: 1 }, { opacity, transform: [{ translateY }] }]}>
        <View style={styles.iconRow}>
          <View style={styles.iconBox}>
            <MapPin size={28} color={theme.colors.accent} strokeWidth={1.75} />
          </View>
        </View>
        <AppText variant="heading" style={styles.title}>Set Gym Location</AppText>
        <AppText variant="body" color={theme.colors.textMuted} style={styles.subtitle}>
          Stand inside your gym, then tap Save. Your location is only used to verify check-ins.
        </AppText>

        {phase === "permission" && (
          <View style={styles.section}>
            <Card>
              <AppText variant="bodySemiBold" style={styles.cardTitle}>Location access needed</AppText>
              <AppText variant="body" color={theme.colors.textMuted} style={styles.cardBody}>
                {permPermanentlyDenied
                  ? "Location access is blocked. Open Settings, allow Location for Forge, then return here."
                  : "Forge needs your foreground location to record where your gym is. It is never shared."}
              </AppText>
            </Card>
            <View style={styles.btnRow}>
              {permPermanentlyDenied ? (
                <>
                  <PrimaryButton onPress={openSettings}>Open Settings</PrimaryButton>
                  <SecondaryButton onPress={() => void requestPermission()}>
                    Already allowed? Check again
                  </SecondaryButton>
                </>
              ) : (
                <PrimaryButton onPress={() => void requestPermission()}>
                  Allow Location
                </PrimaryButton>
              )}
              <SecondaryButton onPress={() => router.back()}>Go Back</SecondaryButton>
            </View>
          </View>
        )}

        {phase === "locating" && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.accent} />
            <AppText variant="body" color={theme.colors.textMuted} style={styles.loadingText}>
              Getting your position…
            </AppText>
            <SecondaryButton onPress={() => { stopWatching(); router.back(); }}>
              Cancel
            </SecondaryButton>
          </View>
        )}

        {(phase === "ready" || phase === "saving") && coords && (
          <View style={styles.section}>
            <Card>
              <View style={styles.accuracyRow}>
                <View>
                  <AppText variant="captionMedium" color={theme.colors.textFaint}>GPS Accuracy</AppText>
                  <AppText variant="bodySemiBold" style={{ marginTop: 2 }}>
                    ±{Math.round(coords.accuracyM)} m
                  </AppText>
                </View>
                <View style={[styles.qualityBadge, { borderColor: QUALITY_COLOR[quality!] }]}>
                  <AppText variant="captionMedium" style={{ color: QUALITY_COLOR[quality!] }}>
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

            <AppText variant="captionMedium" color={theme.colors.textFaint} style={styles.sectionLabel}>
              CHECK-IN RADIUS
            </AppText>
            <View style={styles.chipRow}>
              {RADIUS_OPTIONS.map((r) => (
                <Pressable
                  key={r}
                  style={[styles.chip, radiusM === r && styles.chipActive]}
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
              {permState?.granted && (
                <SecondaryButton onPress={startLocating} disabled={phase === "saving"}>
                  Refresh
                </SecondaryButton>
              )}
            </View>
          </View>
        )}

        {phase === "done" && (
          <View style={styles.center}>
            <View style={styles.successIcon}>
              <CheckCircle size={40} color={theme.colors.success} strokeWidth={1.5} />
            </View>
            <AppText variant="titleLg" style={styles.loadingText}>Location saved!</AppText>
          </View>
        )}

        {phase === "error" && (
          <View style={styles.section}>
            <Card>
              <AppText variant="bodySemiBold" color={theme.colors.danger} style={styles.cardTitle}>
                {errorKind === "permission"
                  ? "Location blocked"
                  : errorKind === "services"
                    ? "GPS is off"
                    : "Something went wrong"}
              </AppText>
              <AppText variant="body" color={theme.colors.textMuted} style={styles.cardBody}>
                {errorMsg}
              </AppText>
            </Card>
            <View style={styles.btnRow}>
              {errorKind === "permission" ? (
                permPermanentlyDenied ? (
                  <>
                    <PrimaryButton onPress={openSettings}>Open Settings</PrimaryButton>
                    <SecondaryButton onPress={() => void requestPermission()}>
                      Already allowed? Check again
                    </SecondaryButton>
                  </>
                ) : (
                  <>
                    <PrimaryButton onPress={() => void requestPermission()}>
                      Allow Location
                    </PrimaryButton>
                    <SecondaryButton onPress={openSettings}>Open Settings</SecondaryButton>
                  </>
                )
              ) : errorKind === "save" ? (
                <PrimaryButton onPress={() => void handleSave()}>Try Again</PrimaryButton>
              ) : (
                <PrimaryButton onPress={startLocating}>Try Again</PrimaryButton>
              )}
              <SecondaryButton onPress={() => router.back()}>Go Back</SecondaryButton>
            </View>
          </View>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  iconRow: { marginTop: 16, marginBottom: 16 },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: "rgba(255,122,26,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  title:        { fontSize: 28, marginBottom: 8 },
  subtitle:     { lineHeight: 22, marginBottom: 32 },
  section:      { gap: 16 },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  loadingText:  { marginTop: 8, textAlign: "center" },
  cardTitle:    { marginBottom: 6 },
  cardBody:     { lineHeight: 20 },
  accuracyRow:  { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  qualityBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.radius.full, borderWidth: 1 },
  poorHint:     { marginTop: 10, lineHeight: 18 },
  sectionLabel: { letterSpacing: 1, marginTop: 8 },
  chipRow:      { flexDirection: "row", gap: 10 },
  chip: {
    flex:            1,
    paddingVertical: 12,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
  },
  chipActive:  { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  btnRow:      { gap: 10 },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(61,220,151,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
});
