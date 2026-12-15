"use client";
/**
 * Check-in modal — full-screen camera flow.
 *
 * Route: app/(app)/checkin.tsx
 * Open as: router.push("/(app)/checkin")
 *
 * Phases:
 *   permission → camera → preview → submitting → success | error
 */
import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
  Image,
  Dimensions,
} from "react-native";
import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import * as Location from "expo-location";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { X, FlipHorizontal2, CheckCircle, RotateCcw, MapPin } from "lucide-react-native";

import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";
import { api, ApiError } from "../../src/api/client";
import { getCheckinPhoto, saveCheckinPhoto } from "../../src/lib/checkinStorage";
import { queryKeys } from "../../src/lib/queryClient";
import type { CheckinResult, GymSummary } from "../../src/types/api";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

// ─── Types ────────────────────────────────────────────────────────────────────

type Phase =
  | "permission"
  | "camera"
  | "preview"
  | "submitting"
  | "success"
  | "error";

interface ApiCheckinError {
  code:       string;
  message:    string;
  distanceM?: number;
  radiusM?:   number;
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CheckinScreen() {
  const queryClient = useQueryClient();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [phase,       setPhase]      = useState<Phase>(
    cameraPermission?.granted ? "camera" : "permission",
  );
  const [facing,      setFacing]     = useState<CameraType>("back");
  const [photoUri,    setPhotoUri]   = useState<string | null>(null);
  const [checkinDate, setCheckinDate] = useState<string | null>(null);
  const [apiError,    setApiError]   = useState<ApiCheckinError | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const shutterScale = useRef(new Animated.Value(1)).current;

  // ── Permission handling ─────────────────────────────────────────────────────
  const handleRequestPermission = async () => {
    const result = await requestCameraPermission();
    if (result.granted) {
      setPhase("camera");
    }
    // If denied, the UI shows the denied state automatically
  };

  const openSettings = () => void Linking.openSettings();

  // ── Flip camera ─────────────────────────────────────────────────────────────
  const flipCamera = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFacing((f) => (f === "back" ? "front" : "back"));
  };

  // ── Shutter press animation ─────────────────────────────────────────────────
  const pressShutter = () =>
    Animated.sequence([
      Animated.timing(shutterScale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
      Animated.timing(shutterScale, { toValue: 1,   duration: 150, useNativeDriver: true }),
    ]).start();

  // ── Capture photo ───────────────────────────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!cameraRef.current) return;
    pressShutter();

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality:              0.85,
        skipProcessing:       false,
        exif:                 false,
      });
      if (!photo?.uri) throw new Error("Camera returned no photo");
      setPhotoUri(photo.uri);
      setPhase("preview");
    } catch (err) {
      console.warn("[checkin] capture error:", String(err));
      setApiError({ code: "CAPTURE_ERROR", message: "Could not take photo. Please try again." });
      setPhase("error");
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // ── Retake ──────────────────────────────────────────────────────────────────
  const handleRetake = async () => {
    // Delete temp file
    if (photoUri) {
      try { await FileSystem.deleteAsync(photoUri, { idempotent: true }); } catch {}
    }
    setPhotoUri(null);
    setPhase("camera");
  };

  // ── Submit check-in ─────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!photoUri) return;
    setPhase("submitting");

    // Get location
    let locationResult: Location.LocationObject;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setApiError({
          code:    "LOCATION_DENIED",
          message: "Location permission is required to check in. Please enable it in Settings.",
        });
        setPhase("error");
        return;
      }

      locationResult = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });
    } catch {
      setApiError({
        code:    "LOCATION_UNAVAILABLE",
        message: "Could not get your location. Make sure Location Services are on and try again.",
      });
      setPhase("error");
      return;
    }

    // Guard: mocked location (Android)
    const coords = locationResult.coords;
    if (Platform.OS === "android" && (coords as unknown as { mocked?: boolean }).mocked === true) {
      setApiError({
        code:    "MOCKED_LOCATION",
        message: "Mocked/fake location detected. Disable any fake GPS apps and try again.",
      });
      setPhase("error");
      return;
    }

    // POST to API
    try {
      const result = await api.post<{
        checkin:              CheckinResult;
        distanceM:            number;
        currentStreak:        number;
        justReachedMilestone: number | null;
      }>(
        "/api/v1/checkins",
        {
          lat:       coords.latitude,
          lng:       coords.longitude,
          accuracyM: coords.accuracy ?? 999,
        },
      );

      const date = result.checkin.checkinDate;
      setCheckinDate(date);

      // Persist photo into app documents
      const destDir = FileSystem.documentDirectory + "checkins/";
      await FileSystem.makeDirectoryAsync(destDir, { intermediates: true });
      const destPath = destDir + date + ".jpg";
      await FileSystem.copyAsync({ from: photoUri, to: destPath });

      // Save path in AsyncStorage
      await saveCheckinPhoto(date, destPath);

      // Delete temp cache file
      try { await FileSystem.deleteAsync(photoUri, { idempotent: true }); } catch {}

      // Refresh cached summary and history
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      void queryClient.invalidateQueries({ queryKey: queryKeys.checkinsRoot });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Navigate: milestone celebration if applicable, otherwise home
      const milestone = result.justReachedMilestone;
      if (milestone) {
        router.replace({
          pathname: "/(app)/milestone",
          params:   { n: String(milestone) },
        });
      } else {
        setPhase("success");
      }
    } catch (err) {
      // If a retry or lost response caused 409 ALREADY_CHECKED_IN, treat it
      // as success and refetch the summary instead of showing an error.
      if (err instanceof ApiError && err.status === 409 && err.code === "ALREADY_CHECKED_IN") {
        console.warn("[checkin] 409 ALREADY_CHECKED_IN — treating as success and refetching summary");
        void queryClient.invalidateQueries({ queryKey: queryKeys.checkinsRoot });

        let freshSummary: GymSummary | null = null;
        try {
          freshSummary = await queryClient.fetchQuery({
            queryKey:  queryKeys.summary,
            queryFn:   () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
            staleTime: 0,
          });
        } catch (summaryErr) {
          console.warn("[checkin] summary refetch after 409 failed:", String(summaryErr));
          void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
        }

        const doneToday = freshSummary?.checkedInToday
          ? [...freshSummary.week].reverse().find((d) => d.status === "done")?.date ?? null
          : null;

        if (doneToday) {
          setCheckinDate(doneToday);
          try {
            const existingPhoto = await getCheckinPhoto(doneToday);
            if (!existingPhoto) {
              const destDir = FileSystem.documentDirectory + "checkins/";
              await FileSystem.makeDirectoryAsync(destDir, { intermediates: true });
              const destPath = destDir + doneToday + ".jpg";
              await FileSystem.copyAsync({ from: photoUri, to: destPath });
              await saveCheckinPhoto(doneToday, destPath);
            }
          } catch {}
        }

        try { await FileSystem.deleteAsync(photoUri, { idempotent: true }); } catch {}
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        const milestone = freshSummary?.justReachedMilestone;
        if (milestone) {
          router.replace({
            pathname: "/(app)/milestone",
            params:   { n: String(milestone) },
          });
        } else {
          setPhase("success");
        }
        return;
      }

      if (err instanceof ApiError) {
        // Try to parse extra fields from the error response
        const extra = (err as ApiError & { distanceM?: number; radiusM?: number });
        setApiError({
          code:      err.code,
          message:   err.message,
          distanceM: extra.distanceM,
          radiusM:   extra.radiusM,
        });
      } else {
        setApiError({ code: "UNKNOWN", message: "Something went wrong. Please try again." });
      }
      setPhase("error");
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  // Permission prompt
  if (phase === "permission" || (phase === "camera" && !cameraPermission?.granted)) {
    const denied = cameraPermission?.canAskAgain === false;
    return (
      <View style={styles.permRoot}>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <X size={22} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.permContent}>
          <View style={styles.permIcon}>
            <AppText style={styles.permEmoji}>📸</AppText>
          </View>
          <AppText variant="heading" style={styles.permTitle}>Camera needed</AppText>
          <AppText variant="body" color={theme.colors.textMuted} style={styles.permBody}>
            {denied
              ? "Camera access was denied. Open Settings and allow Camera for Forge."
              : "Forge uses your camera to take a proof photo when you check in. Photos stay on your phone."}
          </AppText>
          {denied ? (
            <Pressable style={styles.permBtn} onPress={openSettings}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Open Settings</AppText>
            </Pressable>
          ) : (
            <Pressable style={styles.permBtn} onPress={() => void handleRequestPermission()}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Allow Camera</AppText>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  // Camera viewfinder
  if (phase === "camera") {
    return (
      <View style={styles.cameraRoot}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
        />

        {/* Top bar */}
        <View style={styles.cameraTop}>
          <Pressable style={styles.iconBtn} onPress={() => router.back()}>
            <X size={22} color="#fff" strokeWidth={1.75} />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={flipCamera}>
            <FlipHorizontal2 size={22} color="#fff" strokeWidth={1.75} />
          </Pressable>
        </View>

        {/* Bottom shutter */}
        <View style={styles.cameraBottom}>
          <AppText variant="captionMedium" color="rgba(255,255,255,0.6)" style={styles.cameraHint}>
            Take your gym proof photo
          </AppText>
          <Animated.View style={{ transform: [{ scale: shutterScale }] }}>
            <Pressable
              style={styles.shutterOuter}
              onPress={() => void handleCapture()}
            >
              <View style={styles.shutterInner} />
            </Pressable>
          </Animated.View>
        </View>
      </View>
    );
  }

  // Preview
  if (phase === "preview" && photoUri) {
    return (
      <View style={styles.previewRoot}>
        <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />

        {/* Dark overlay at bottom */}
        <View style={styles.previewOverlay}>
          <AppText variant="bodySemiBold" color="#fff" style={styles.previewLabel}>
            Use this photo?
          </AppText>
          <View style={styles.previewBtns}>
            <Pressable style={styles.previewBtnSecondary} onPress={() => void handleRetake()}>
              <RotateCcw size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
              <AppText variant="bodySemiBold" color={theme.colors.textMuted}>Retake</AppText>
            </Pressable>
            <Pressable style={styles.previewBtnPrimary} onPress={() => void handleSubmit()}>
              <CheckCircle size={18} color="#fff" strokeWidth={1.75} />
              <AppText variant="bodySemiBold" color="#fff">Use Photo</AppText>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  // Submitting
  if (phase === "submitting") {
    return (
      <View style={styles.centeredRoot}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <AppText variant="body" color={theme.colors.textMuted} style={styles.centeredText}>
          Verifying location…
        </AppText>
      </View>
    );
  }

  // Success
  if (phase === "success") {
    return (
      <View style={styles.centeredRoot}>
        <View style={styles.successRing}>
          <CheckCircle size={48} color={theme.colors.success} strokeWidth={1.5} />
        </View>
        <AppText variant="heading" style={styles.successTitle}>Checked in! 🔥</AppText>
        <AppText variant="body" color={theme.colors.textMuted} style={styles.centeredText}>
          {checkinDate ?? "Great work today."}
        </AppText>
        <Pressable style={styles.doneBtn} onPress={() => router.replace("/(app)/")}>
          <AppText variant="bodySemiBold" color={theme.colors.accent}>Done</AppText>
        </Pressable>
      </View>
    );
  }

  // Error
  if (phase === "error" && apiError) {
    return (
      <View style={styles.centeredRoot}>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <X size={22} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>

        <ErrorCard error={apiError} onRetry={() => setPhase("camera")} />
      </View>
    );
  }

  return null;
}

// ─── Error card ───────────────────────────────────────────────────────────────

function ErrorCard({
  error,
  onRetry,
}: {
  error:   ApiCheckinError;
  onRetry: () => void;
}) {
  const icon = error.code === "TOO_FAR_FROM_GYM" ? (
    <MapPin size={36} color={theme.colors.danger} strokeWidth={1.5} />
  ) : (
    <X size={36} color={theme.colors.danger} strokeWidth={1.5} />
  );

  const action = (() => {
    switch (error.code) {
      case "GYM_LOCATION_NOT_SET":
        return (
          <Pressable style={styles.errorActionBtn} onPress={() => router.replace("/(app)/set-gym-location")}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Set Gym Location</AppText>
          </Pressable>
        );
      case "LOCATION_DENIED":
        return (
          <Pressable style={styles.errorActionBtn} onPress={() => void Linking.openSettings()}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Open Settings</AppText>
          </Pressable>
        );
      case "REST_DAY":
      case "ALREADY_CHECKED_IN":
        return (
          <Pressable style={styles.errorActionBtn} onPress={() => router.replace("/(app)/")}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Go Home</AppText>
          </Pressable>
        );
      default:
        return (
          <Pressable style={styles.errorActionBtn} onPress={onRetry}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Try Again</AppText>
          </Pressable>
        );
    }
  })();

  return (
    <View style={styles.errorCard}>
      <View style={styles.errorIconBox}>{icon}</View>
      <AppText variant="titleLg" style={styles.errorTitle}>{errorTitle(error.code)}</AppText>
      <AppText variant="body" color={theme.colors.textMuted} style={styles.errorBody}>
        {error.message}
      </AppText>
      {error.code === "TOO_FAR_FROM_GYM" && error.distanceM != null && (
        <View style={styles.distanceRow}>
          <AppText variant="bodySemiBold" color={theme.colors.danger}>
            {error.distanceM} m away
          </AppText>
          <AppText variant="body" color={theme.colors.textMuted}>
            {" "}/ {error.radiusM} m allowed
          </AppText>
        </View>
      )}
      {action}
    </View>
  );
}

function errorTitle(code: string): string {
  switch (code) {
    case "GYM_LOCATION_NOT_SET": return "Gym Not Set";
    case "REST_DAY":             return "Rest Day";
    case "ALREADY_CHECKED_IN":  return "Already Done";
    case "LOW_GPS_ACCURACY":    return "Weak GPS";
    case "TOO_FAR_FROM_GYM":   return "Too Far Away";
    case "MOCKED_LOCATION":     return "Fake GPS";
    case "LOCATION_DENIED":     return "No Location";
    default:                    return "Check-In Failed";
  }
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // Permission
  permRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
  },
  closeBtn: {
    position: "absolute",
    top:      52,
    right:    20,
    zIndex:   10,
    padding:  8,
  },
  permContent: {
    flex:           1,
    paddingHorizontal: theme.screenPadding,
    alignItems:     "center",
    justifyContent: "center",
    gap:            16,
  },
  permIcon: {
    width:           80,
    height:          80,
    borderRadius:    28,
    backgroundColor: theme.colors.surfaceRaised,
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    8,
  },
  permEmoji: {
    fontSize: 36,
    color: theme.colors.text,
  },
  permTitle: {
    fontSize:  28,
    textAlign: "center",
  },
  permBody: {
    textAlign:  "center",
    lineHeight: 22,
    maxWidth:   320,
  },
  permBtn: {
    marginTop:         8,
    paddingVertical:   14,
    paddingHorizontal: 32,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.accentSoft,
    borderWidth:       1,
    borderColor:       theme.colors.accent,
  },

  // Camera
  cameraRoot: {
    flex:            1,
    backgroundColor: "#000",
  },
  cameraTop: {
    position:         "absolute",
    top:              0,
    left:             0,
    right:            0,
    paddingTop:       52,
    paddingHorizontal: 20,
    flexDirection:    "row",
    justifyContent:   "space-between",
    zIndex:           10,
  },
  iconBtn: {
    width:           44,
    height:          44,
    borderRadius:    22,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems:      "center",
    justifyContent:  "center",
  },
  cameraBottom: {
    position:  "absolute",
    bottom:    0,
    left:      0,
    right:     0,
    paddingBottom: 48,
    alignItems:   "center",
    gap:          20,
  },
  cameraHint: {
    textAlign: "center",
  },
  // Ember ring shutter
  shutterOuter: {
    width:           80,
    height:          80,
    borderRadius:    40,
    borderWidth:     3,
    borderColor:     theme.colors.accent,
    alignItems:      "center",
    justifyContent:  "center",
    shadowColor:     theme.colors.accentGlow,
    shadowOffset:    { width: 0, height: 0 },
    shadowOpacity:   0.9,
    shadowRadius:    16,
    elevation:       10,
  },
  shutterInner: {
    width:           62,
    height:          62,
    borderRadius:    31,
    backgroundColor: "#fff",
  },

  // Preview
  previewRoot: {
    flex:            1,
    backgroundColor: "#000",
  },
  previewImage: {
    width:  SCREEN_W,
    height: SCREEN_H,
  },
  previewOverlay: {
    position:         "absolute",
    bottom:           0,
    left:             0,
    right:            0,
    paddingBottom:    48,
    paddingTop:       24,
    paddingHorizontal: 24,
    backgroundColor:  "rgba(0,0,0,0.65)",
    gap:              16,
  },
  previewLabel: {
    fontSize:  18,
    textAlign: "center",
  },
  previewBtns: {
    flexDirection: "row",
    gap:           12,
  },
  previewBtnSecondary: {
    flex:              1,
    flexDirection:     "row",
    gap:               8,
    paddingVertical:   14,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    alignItems:        "center",
    justifyContent:    "center",
  },
  previewBtnPrimary: {
    flex:              1,
    flexDirection:     "row",
    gap:               8,
    paddingVertical:   14,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.accent,
    alignItems:        "center",
    justifyContent:    "center",
  },

  // Submitting / success / error shared
  centeredRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
    alignItems:      "center",
    justifyContent:  "center",
    paddingHorizontal: theme.screenPadding,
    gap:             16,
  },
  centeredText: {
    textAlign:  "center",
    marginTop:  8,
    lineHeight: 22,
  },
  successRing: {
    width:           100,
    height:          100,
    borderRadius:    50,
    backgroundColor: "rgba(61,220,151,0.12)",
    borderWidth:     1,
    borderColor:     "rgba(61,220,151,0.3)",
    alignItems:      "center",
    justifyContent:  "center",
  },
  successTitle: {
    fontSize:   28,
    textAlign:  "center",
    marginTop:  8,
  },
  doneBtn: {
    marginTop:         16,
    paddingVertical:   14,
    paddingHorizontal: 36,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.accentSoft,
    borderWidth:       1,
    borderColor:       theme.colors.accent,
  },

  // Error card
  errorCard: {
    width:          "100%",
    gap:            12,
    alignItems:     "center",
  },
  errorIconBox: {
    width:           80,
    height:          80,
    borderRadius:    40,
    backgroundColor: "rgba(255,92,92,0.1)",
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    4,
  },
  errorTitle: {
    fontSize:  24,
    textAlign: "center",
  },
  errorBody: {
    textAlign:  "center",
    lineHeight: 22,
    maxWidth:   320,
  },
  distanceRow: {
    flexDirection: "row",
    alignItems:    "baseline",
  },
  errorActionBtn: {
    marginTop:         8,
    paddingVertical:   14,
    paddingHorizontal: 32,
    borderRadius:      theme.radius.lg,
    backgroundColor:   theme.colors.accentSoft,
    borderWidth:       1,
    borderColor:       theme.colors.accent,
  },
});
