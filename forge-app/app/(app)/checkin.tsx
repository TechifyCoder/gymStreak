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
  Image,
  Dimensions,
} from "react-native";
import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import * as Location from "expo-location";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { X, FlipHorizontal2, CheckCircle, RotateCcw, MapPin, Camera } from "lucide-react-native";

import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";
import { ErrorState } from "../../src/components/ErrorState";
import { api } from "../../src/api/client";
import {
  startOfflineCheckin,
  validateLocalOfflineFix,
} from "../../src/checkin/offlineQueue";
import { isNetworkError } from "../../src/checkin/offlineSync";
import { formatMmSs, mapCheckinError, type MappedCheckinError } from "../../src/lib/checkinErrors";
import { saveLastCheckinPhoto, todayDateIST } from "../../src/lib/lastPhoto";
import { getVerifiedLocation } from "../../src/lib/verifiedLocation";
import { queryKeys } from "../../src/lib/queryClient";
import { FirstCheckinReminderCard } from "../../src/reminders/FirstCheckinReminderCard";
import type { GymHabit, StartCheckinResponse } from "../../src/types/api";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

// ─── Types ────────────────────────────────────────────────────────────────────

type Phase =
  | "permission"
  | "camera"
  | "preview"
  | "submitting"
  | "success"
  | "error";

interface ApiCheckinError extends MappedCheckinError {}

const RETRY_LOCATION_CODES = new Set([
  "LOCATION_DENIED",
  "LOCATION_SERVICES_OFF",
  "LOCATION_TIMEOUT",
  "LOCATION_UNAVAILABLE",
  "LOW_ACCURACY",
  "STALE_LOCATION",
  "MOCK_LOCATION",
  "NOT_IN_RADIUS",
]);

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CheckinScreen() {
  const queryClient = useQueryClient();
  const [cameraPermission, requestCameraPermission, getCameraPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>("permission");
  const [facing, setFacing] = useState<CameraType>("back");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [startInfo, setStartInfo] = useState<StartCheckinResponse | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("Verifying location...");
  const [apiError, setApiError] = useState<ApiCheckinError | null>(null);
  const [isFocused, setIsFocused] = useState(true);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === "active");

  const cameraRef = useRef<CameraView>(null);
  const shutterScale = useRef(new Animated.Value(1)).current;
  const phaseRef = useRef<Phase>(phase);
  const apiErrorRef = useRef<ApiCheckinError | null>(apiError);
  const photoUriRef = useRef<string | null>(photoUri);
  const submitRef = useRef<(() => Promise<void>) | null>(null);

  phaseRef.current = phase;
  apiErrorRef.current = apiError;
  photoUriRef.current = photoUri;

  // Advance automatically whenever camera permission resolves or is granted
  useEffect(() => {
    if (cameraPermission?.granted && phase === "permission") {
      console.warn("[checkin] camera permission granted — advancing to camera");
      setPhase("camera");
    }
  }, [cameraPermission?.granted, phase]);

  // Refresh permission & reset stale terminal states on screen focus
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);

      if (phaseRef.current === "success" || phaseRef.current === "error") {
        setApiError(null);
        setPhotoUri(null);
        setStartInfo(null);
        setOfflineSaved(false);
        setPhase("permission");
      }

      void (async () => {
        try {
          const perm = await getCameraPermission();
          console.warn("[checkin] focus camera perm:", perm.status, "granted:", perm.granted, "canAskAgain:", perm.canAskAgain);
          if (perm.granted && (phaseRef.current === "permission" || phaseRef.current === "success" || phaseRef.current === "error")) {
            setPhase("camera");
          }
        } catch (err) {
          console.warn("[checkin] getCameraPermission on focus failed:", String(err));
        }
      })();

      return () => {
        setIsFocused(false);
      };
    }, [getCameraPermission]),
  );

  // Re-check permissions when returning from Android Settings
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const active = nextState === "active";
      setIsAppActive(active);
      if (!active) return;

      void (async () => {
        try {
          if (phaseRef.current === "permission") {
            const cam = await getCameraPermission();
            console.warn("[checkin] foreground camera perm:", cam.status, "granted:", cam.granted, "canAskAgain:", cam.canAskAgain);
            if (cam.granted) {
              setPhase("camera");
            }
            return;
          }

          if (
            phaseRef.current === "error" &&
            apiErrorRef.current?.code === "LOCATION_DENIED" &&
            photoUriRef.current
          ) {
            const loc = await Location.getForegroundPermissionsAsync();
            console.warn("[checkin] foreground location perm:", loc.status, "granted:", loc.granted);
            if (loc.granted) {
              setApiError(null);
              void submitRef.current?.();
            }
          }
        } catch (err) {
          console.warn("[checkin] foreground permission re-check failed:", String(err));
        }
      })();
    });

    return () => sub.remove();
  }, [getCameraPermission]);

  // ── Permission handling ─────────────────────────────────────────────────────
  const handleRequestPermission = async () => {
    try {
      const existing = await getCameraPermission();
      if (existing.granted) {
        setPhase("camera");
        return;
      }

      const result = await requestCameraPermission();
      console.warn("[checkin] requestCameraPermission:", result.status, "granted:", result.granted, "canAskAgain:", result.canAskAgain);
      if (result.granted) {
        setPhase("camera");
      }
    } catch (err) {
      console.warn("[checkin] requestCameraPermission error:", String(err));
      setApiError({
        code: "CAPTURE_ERROR",
        message: "Could not request camera permission. Please try again.",
        isNetwork: false,
      });
      setPhase("error");
    }
  };

  const openSettings = () => {
    void Linking.openSettings().catch((err) => {
      console.warn("[checkin] openSettings failed:", String(err));
    });
  };

  // ── Flip camera ─────────────────────────────────────────────────────────────
  const flipCamera = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFacing((f) => (f === "back" ? "front" : "back"));
  };

  // ── Shutter press animation ─────────────────────────────────────────────────
  const pressShutter = () =>
    Animated.sequence([
      Animated.timing(shutterScale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
      Animated.timing(shutterScale, { toValue: 1, duration: 150, useNativeDriver: true }),
    ]).start();

  // ── Capture photo ───────────────────────────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!cameraRef.current) return;
    pressShutter();

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
        exif: false,
      });
      if (!photo?.uri) throw new Error("Camera returned no photo");
      setPhotoUri(photo.uri);
      setPhase("preview");
    } catch (err) {
      console.warn("[checkin] capture error:", String(err));
      setApiError({
        code: "CAPTURE_ERROR",
        message: "Could not take photo. Please try again.",
        isNetwork: false,
      });
      setPhase("error");
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // ── Retake ──────────────────────────────────────────────────────────────────
  const handleRetake = async () => {
    if (photoUri) {
      try { await FileSystem.deleteAsync(photoUri, { idempotent: true }); } catch { }
    }
    setPhotoUri(null);
    setApiError(null);
    setPhase("camera");
  };

  // ── Submit START check-in ───────────────────────────────────────────────────
  // Live call runs first. Only falls back to offline mode on a NETWORK problem
  // (no response / timeout after retries). Never falls back on server errors.
  const handleSubmit = async () => {
    const activePhotoUri = photoUriRef.current;
    if (!activePhotoUri) return;
    setPhase("submitting");
    setSubmitStatus("Verifying location...");
    setApiError(null);
    setOfflineSaved(false);

    let capturedFix: Awaited<ReturnType<typeof getVerifiedLocation>>;
    try {
      capturedFix = await getVerifiedLocation({
        onStatus: (msg) => setSubmitStatus(msg),
      });
    } catch (locErr) {
      console.warn("[checkin] location failed:", String(locErr));
      const mapped = mapCheckinError(locErr);
      if (mapped.code !== "LOCATION_DENIED") {
        try { await FileSystem.deleteAsync(activePhotoUri, { idempotent: true }); } catch { }
        setPhotoUri(null);
      }
      setApiError(mapped);
      setPhase("error");
      return;
    }

    try {
      const result = await api.post<StartCheckinResponse>(
        "/api/v1/checkins",
        {
          latitude:  capturedFix.latitude,
          longitude: capturedFix.longitude,
          accuracy:  capturedFix.accuracy,
          timestamp: capturedFix.timestamp,
          mocked:    capturedFix.mocked,
        },
      );

      // Keep ONLY the latest Gym proof photo locally (never uploaded; errors ignored silently)
      await saveLastCheckinPhoto(activePhotoUri, todayDateIST());

      setStartInfo(result);

      // Refetch summary so Home immediately reflects started/completed status
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      if (result.status === "completed") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.checkinsRoot });
        void queryClient.invalidateQueries({ queryKey: queryKeys.historyRoot });
        void queryClient.invalidateQueries({ queryKey: queryKeys.badges });
        void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPhase("success");
    } catch (err) {
      console.warn("[checkin] start failed:", String(err));

      // Offline fallback: ONLY on network/timeout errors (never on 4xx/5xx server responses)
      if (isNetworkError(err)) {
        const cachedHabit = queryClient.getQueryData<GymHabit>(queryKeys.habitGym);
        if (
          !cachedHabit ||
          cachedHabit.locationLat === null ||
          cachedHabit.locationLng === null
        ) {
          setApiError({
            code: "GYM_SETUP_REQUIRED",
            message: "Connect to the internet once to set up your gym",
            isNetwork: false,
          });
          setPhase("error");
          return;
        }

        const offlineFix = {
          latitude:    capturedFix.latitude,
          longitude:   capturedFix.longitude,
          accuracy:    capturedFix.accuracy,
          timestampMs: capturedFix.timestamp,
          mocked:      capturedFix.mocked,
        };
        const localCheck = validateLocalOfflineFix(offlineFix, {
          lat:     cachedHabit.locationLat,
          lng:     cachedHabit.locationLng,
          radiusM: cachedHabit.radiusM,
        });

        if (!localCheck.ok) {
          try { await FileSystem.deleteAsync(activePhotoUri, { idempotent: true }); } catch { }
          setPhotoUri(null);
          setApiError({
            code: localCheck.code,
            message:
              localCheck.code === "MOCK_LOCATION"
                ? "Mock location is on. Turn off fake GPS apps and try again."
                : localCheck.code === "LOW_ACCURACY"
                  ? "GPS is not precise enough. Step outside or near a window and try again."
                  : `You are ${localCheck.distanceMeters ?? 0} m from the gym.`,
            isNetwork: false,
            distanceMeters: localCheck.distanceMeters,
          });
          setPhase("error");
          return;
        }

        const savedPhoto = await saveLastCheckinPhoto(activePhotoUri, todayDateIST());
        await startOfflineCheckin({
          startFix: offlineFix,
          photoUri: savedPhoto?.uri ?? null,
        });
        setOfflineSaved(true);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPhase("success");
        return;
      }

      const mapped = mapCheckinError(err);
      // On server/location rejection, remove the temp photo and keep the previous last photo intact
      if (!mapped.isNetwork && mapped.code !== "LOCATION_DENIED") {
        try { await FileSystem.deleteAsync(activePhotoUri, { idempotent: true }); } catch { }
        setPhotoUri(null);
      }
      setApiError(mapped);
      setPhase("error");
    }
  };

  submitRef.current = handleSubmit;

  // ── Render ──────────────────────────────────────────────────────────────────

  // Permission prompt
  if (phase === "permission" || (phase === "camera" && !cameraPermission?.granted)) {
    const permanentlyDenied = cameraPermission?.canAskAgain === false;
    return (
      <View style={styles.permRoot}>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <X size={22} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.permContent}>
          <View style={styles.permIcon}>
            <Camera size={32} color={theme.colors.accent} strokeWidth={1.75} />
          </View>
          <AppText variant="heading" style={styles.permTitle}>Camera needed</AppText>
          <AppText variant="body" color={theme.colors.textMuted} style={styles.permBody}>
            {permanentlyDenied
              ? "Camera access was denied. Open Settings, allow Camera for Forge, then return here."
              : "Forge uses your camera to take a proof photo when you check in. Photos stay on your phone."}
          </AppText>
          {permanentlyDenied ? (
            <>
              <Pressable style={styles.permBtn} onPress={openSettings}>
                <AppText variant="bodySemiBold" color={theme.colors.accent}>Open Settings</AppText>
              </Pressable>
              <Pressable style={styles.permSecondaryBtn} onPress={() => void handleRequestPermission()}>
                <AppText variant="captionMedium" color={theme.colors.textMuted}>Already allowed? Check again</AppText>
              </Pressable>
            </>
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
          active={isFocused && isAppActive && phase === "camera"}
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
          {submitStatus}
        </AppText>
      </View>
    );
  }

  // Success (Start recorded — live countdown continues on Home from server or offline state)
  if (phase === "success") {
    if (offlineSaved) {
      return (
        <View style={styles.centeredRoot}>
          <View style={styles.successRing}>
            <CheckCircle size={48} color={theme.colors.accent} strokeWidth={1.5} />
          </View>
          <AppText variant="heading" style={styles.successTitle}>
            Saved on your phone
          </AppText>
          <AppText variant="body" color={theme.colors.textMuted} style={styles.centeredText}>
            Offline. Complete your workout after 20 minutes from the home screen.
          </AppText>
          <Pressable style={styles.doneBtn} onPress={() => router.replace("/(app)/")}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Back to Home</AppText>
          </Pressable>
        </View>
      );
    }

    const isCompleted = startInfo?.status === "completed";
    const mins = startInfo?.minStayMinutes ?? 20;
    const unlockSec = startInfo?.canCompleteAt
      ? Math.max(0, Math.ceil((Date.parse(startInfo.canCompleteAt) - Date.now()) / 1000))
      : mins * 60;
    return (
      <View style={styles.centeredRoot}>
        <View style={styles.successRing}>
          <CheckCircle size={48} color={isCompleted ? theme.colors.success : theme.colors.accent} strokeWidth={1.5} />
        </View>
        <AppText variant="heading" style={styles.successTitle}>
          {isCompleted ? "Checked in" : "Workout started"}
        </AppText>
        <AppText variant="body" color={theme.colors.textMuted} style={styles.centeredText}>
          {isCompleted
            ? "Today's check-in is already completed."
            : unlockSec > 0
              ? `Complete unlocks in ${formatMmSs(unlockSec)}. Return home to track the timer.`
              : "You can complete your workout on the home screen."}
        </AppText>
        <FirstCheckinReminderCard />
        <Pressable style={styles.doneBtn} onPress={() => router.replace("/(app)/")}>
          <AppText variant="bodySemiBold" color={theme.colors.accent}>Back to Home</AppText>
        </Pressable>
      </View>
    );
  }

  // Error
  if (phase === "error" && apiError) {
    const canRetryLocation = Boolean(photoUri) && (apiError.isNetwork || RETRY_LOCATION_CODES.has(apiError.code));
    if (apiError.isNetwork) {
      return (
        <View style={styles.centeredRoot}>
          <Pressable style={styles.closeBtn} onPress={() => router.back()}>
            <X size={22} color={theme.colors.textMuted} strokeWidth={1.75} />
          </Pressable>
          <ErrorState
            title="Couldn't connect"
            message={apiError.message}
            retryLabel="Retry"
            onRetry={canRetryLocation ? () => void handleSubmit() : () => setPhase("camera")}
          />
        </View>
      );
    }
    return (
      <View style={styles.centeredRoot}>
        <Pressable style={styles.closeBtn} onPress={() => router.back()}>
          <X size={22} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>

        <ErrorCard
          error={apiError}
          onRetry={canRetryLocation ? () => void handleSubmit() : () => setPhase("camera")}
          onRetake={photoUri ? () => void handleRetake() : undefined}
        />
      </View>
    );
  }

  return null;
}

// ─── Error card ───────────────────────────────────────────────────────────────

function ErrorCard({
  error,
  onRetry,
  onRetake,
}: {
  error: ApiCheckinError;
  onRetry: () => void;
  onRetake?: () => void;
}) {
  const icon =
    error.code === "NOT_IN_RADIUS" || error.code === "TOO_FAR_FROM_GYM" ? (
      <MapPin size={36} color={theme.colors.danger} strokeWidth={1.5} />
    ) : (
      <X size={36} color={theme.colors.danger} strokeWidth={1.5} />
    );

  const openSettings = () => {
    void Linking.openSettings().catch((err) => {
      console.warn("[checkin] openSettings failed:", String(err));
    });
  };

  const action = (() => {
    switch (error.code) {
      case "GYM_LOCATION_NOT_SET":
        return (
          <Pressable style={styles.errorActionBtn} onPress={() => router.replace("/(app)/set-gym-location")}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Set Gym Location</AppText>
          </Pressable>
        );
      case "LOCATION_DENIED":
        return error.canAskAgain === false ? (
          <>
            <Pressable style={styles.errorActionBtn} onPress={openSettings}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Open Settings</AppText>
            </Pressable>
            <Pressable style={styles.permSecondaryBtn} onPress={onRetry}>
              <AppText variant="captionMedium" color={theme.colors.textMuted}>Already allowed? Try again</AppText>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable style={styles.errorActionBtn} onPress={onRetry}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Allow Location</AppText>
            </Pressable>
            <Pressable style={styles.permSecondaryBtn} onPress={openSettings}>
              <AppText variant="captionMedium" color={theme.colors.textMuted}>Open Settings</AppText>
            </Pressable>
          </>
        );
      case "REST_DAY":
      case "ALREADY_CHECKED_IN":
      case "ALREADY_COMPLETED":
        return (
          <Pressable style={styles.errorActionBtn} onPress={() => router.replace("/(app)/")}>
            <AppText variant="bodySemiBold" color={theme.colors.accent}>Go Home</AppText>
          </Pressable>
        );
      default:
        return (
          <>
            <Pressable style={styles.errorActionBtn} onPress={onRetry}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Try Again</AppText>
            </Pressable>
            {onRetake && RETRY_LOCATION_CODES.has(error.code) && (
              <Pressable style={styles.permSecondaryBtn} onPress={onRetake}>
                <AppText variant="captionMedium" color={theme.colors.textMuted}>Retake photo</AppText>
              </Pressable>
            )}
          </>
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
      {action}
    </View>
  );
}

function errorTitle(code: string): string {
  switch (code) {
    case "GYM_LOCATION_NOT_SET": return "Gym Not Set";
    case "REST_DAY": return "Rest Day";
    case "ALREADY_CHECKED_IN":
    case "ALREADY_COMPLETED": return "Already Done";
    case "LOW_ACCURACY":
    case "LOW_GPS_ACCURACY": return "Weak GPS";
    case "STALE_LOCATION": return "Stale GPS";
    case "NOT_IN_RADIUS":
    case "TOO_FAR_FROM_GYM": return "Too Far Away";
    case "MOCK_LOCATION": return "Mock Location";
    case "NOT_STARTED": return "Not Started";
    case "LOCATION_DENIED": return "No Location";
    case "LOCATION_SERVICES_OFF": return "GPS Is Off";
    case "LOCATION_TIMEOUT": return "GPS Timed Out";
    default: return "Check-In Failed";
  }
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  permRoot: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  closeBtn: {
    position: "absolute",
    top: 52,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  permContent: {
    flex: 1,
    paddingHorizontal: theme.screenPadding,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  permIcon: {
    width: 80,
    height: 80,
    borderRadius: 28,
    backgroundColor: theme.colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  permEmoji: {
    fontSize: 36,
    color: theme.colors.text,
  },
  permTitle: {
    fontSize: 28,
    textAlign: "center",
  },
  permBody: {
    textAlign: "center",
    lineHeight: 22,
    maxWidth: 320,
  },
  permBtn: {
    marginTop: 8,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  permSecondaryBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  cameraRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  cameraTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 52,
    paddingHorizontal: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    zIndex: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 48,
    alignItems: "center",
    gap: 20,
  },
  cameraHint: {
    textAlign: "center",
  },
  shutterOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: theme.colors.accentGlow,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 16,
    elevation: 10,
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#fff",
  },
  previewRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  previewImage: {
    width: SCREEN_W,
    height: SCREEN_H,
  },
  previewOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 48,
    paddingTop: 24,
    paddingHorizontal: 24,
    backgroundColor: "rgba(0,0,0,0.65)",
    gap: 16,
  },
  previewLabel: {
    fontSize: 18,
    textAlign: "center",
  },
  previewBtns: {
    flexDirection: "row",
    gap: 12,
  },
  previewBtnSecondary: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    paddingVertical: 14,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  previewBtnPrimary: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    paddingVertical: 14,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  centeredRoot: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.screenPadding,
    gap: 16,
  },
  centeredText: {
    textAlign: "center",
    marginTop: 8,
    lineHeight: 22,
  },
  successRing: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "rgba(61,220,151,0.12)",
    borderWidth: 1,
    borderColor: "rgba(61,220,151,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: {
    fontSize: 28,
    textAlign: "center",
    marginTop: 8,
  },
  doneBtn: {
    marginTop: 16,
    paddingVertical: 14,
    paddingHorizontal: 36,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  errorCard: {
    width: "100%",
    gap: 12,
    alignItems: "center",
  },
  errorIconBox: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,92,92,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  errorTitle: {
    fontSize: 24,
    textAlign: "center",
  },
  errorBody: {
    textAlign: "center",
    lineHeight: 22,
    maxWidth: 320,
  },
  distanceRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  errorActionBtn: {
    marginTop: 8,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
});
