/**
 * CheckinActionCard — Home screen check-in control driven by summary.todayStatus.
 *
 * States:
 *   - no-location: "Set your gym location" -> /(app)/set-gym-location
 *   - rest:        "Rest day — recharge" (disabled)
 *   - none:        "Check in" -> /(app)/checkin (photo + Start)
 *   - started:     "Workout started" + live mm:ss countdown from server canCompleteAt
 *                  button disabled with mm:ss until unlocked, then "Complete workout"
 *   - completed:   "Checked in today" (disabled)
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppState, Image, Linking, Modal, Pressable, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { api } from "../api/client";
import {
  canCompleteOffline,
  completeOfflineCheckin,
  dateInKolkata,
  dismissRejectedOfflineRecord,
  estimateOfflineRemainingSeconds,
  loadOfflineQueue,
  mapOfflineRejectMessage,
  monotonicNow,
  subscribeOfflineQueue,
  validateLocalOfflineFix,
  type OfflineCheckinRecord,
} from "../checkin/offlineQueue";
import { syncOfflineCheckins } from "../checkin/offlineSync";
import { formatMmSs, mapCheckinError, type MappedCheckinError } from "../lib/checkinErrors";
import {
  formatPhotoDateIST,
  formatPhotoDateTimeIST,
  loadLastCheckinPhoto,
  todayDateIST,
  type LastCheckinPhotoRecord,
} from "../lib/lastPhoto";
import { getVerifiedLocation } from "../lib/verifiedLocation";
import { queryKeys } from "../lib/queryClient";
import { theme } from "../theme";
import type { BadgesResponse, CheckinResponse, GymHabit, GymSummary, TodayCheckinStatus } from "../types/api";
import { AppText } from "./AppText";
import { ErrorState } from "./ErrorState";
import { PrimaryButton } from "./PrimaryButton";

interface CheckinActionCardProps {
  summary:       GymSummary | undefined;
  todayStatus:   TodayCheckinStatus;
  onStartPress:  () => void;
  onSetLocation: () => void;
}

export function CheckinActionCard({
  summary,
  todayStatus,
  onStartPress,
  onSetLocation,
}: CheckinActionCardProps) {
  const queryClient = useQueryClient();

  const [overrideUnlockMs, setOverrideUnlockMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [completing, setCompleting] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [completeError, setCompleteError] = useState<MappedCheckinError | null>(null);
  const [lastPhoto, setLastPhoto] = useState<LastCheckinPhotoRecord | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [offlineActive, setOfflineActive] = useState<OfflineCheckinRecord | null>(null);
  const [offlineRejected, setOfflineRejected] = useState<OfflineCheckinRecord | null>(null);
  const [offlineMonoNow, setOfflineMonoNow] = useState(() => monotonicNow());

  const refreshOffline = useCallback(async () => {
    const queue = await loadOfflineQueue();
    const today = dateInKolkata(Date.now());
    const active =
      queue.find(
        (r) =>
          r.dateIST === today &&
          (r.status === "started" || r.status === "ready"),
      ) ?? null;
    const rejected =
      queue.find((r) => r.status === "rejected" && !r.dismissed) ?? null;
    setOfflineActive(active);
    setOfflineRejected(rejected);
  }, []);

  useEffect(() => {
    void refreshOffline();
    return subscribeOfflineQueue(() => {
      void refreshOffline();
    });
  }, [refreshOffline]);

  const refreshLastPhoto = useCallback(async () => {
    const rec = await loadLastCheckinPhoto();
    setLastPhoto(rec);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLastPhoto();
      void refreshOffline();
    }, [refreshLastPhoto, refreshOffline]),
  );

  useEffect(() => {
    void refreshLastPhoto();
  }, [todayStatus, refreshLastPhoto]);

  // Reset server-derived TOO_EARLY override whenever canCompleteAt changes
  useEffect(() => {
    setOverrideUnlockMs(null);
    setCompleteError(null);
  }, [summary?.canCompleteAt, todayStatus]);

  const targetMs =
    overrideUnlockMs ??
    (summary?.canCompleteAt ? Date.parse(summary.canCompleteAt) : null);

  const remainingSec =
    todayStatus === "started" && targetMs !== null && Number.isFinite(targetMs)
      ? Math.max(0, Math.ceil((targetMs - nowMs) / 1000))
      : 0;

  // Live 1-second display countdown while workout is started (server still enforces duration)
  useEffect(() => {
    if (todayStatus !== "started" || remainingSec <= 0) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [todayStatus, remainingSec > 0]);

  // Refresh displayed clock immediately when returning from background
  useEffect(() => {
    if (todayStatus !== "started") return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") setNowMs(Date.now());
    });
    return () => sub.remove();
  }, [todayStatus]);

  const handleComplete = async () => {
    setCompleting(true);
    setStatusLabel("Verifying location...");
    setCompleteError(null);

    try {
      const fix = await getVerifiedLocation({
        onStatus: (msg) => setStatusLabel(msg),
      });

      const result = await api.post<CheckinResponse>(
        "/api/v1/habits/gym/checkin/complete",
        {
          latitude:  fix.latitude,
          longitude: fix.longitude,
          accuracy:  fix.accuracy,
          timestamp: fix.timestamp,
          mocked:    fix.mocked,
        },
      );

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Invalidate all affected queries so streak, badges, history, and stats update immediately
      void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      void queryClient.invalidateQueries({ queryKey: queryKeys.badges });
      void queryClient.invalidateQueries({ queryKey: queryKeys.historyRoot });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
      void queryClient.invalidateQueries({ queryKey: queryKeys.checkinsRoot });

      // Trigger existing badge celebration when a new milestone badge is awarded
      const cachedBadges = queryClient.getQueryData<BadgesResponse>(queryKeys.badges);
      if (Array.isArray(result.newBadges) && result.newBadges.length > 0) {
        const highest = Math.max(...result.newBadges);
        const tier = cachedBadges?.badges.find((b) => b.milestone === highest)?.tier;
        router.push({
          pathname: "/(app)/milestone",
          params: {
            n:      String(highest),
            ...(tier ? { tier } : {}),
            unseen: result.newBadges.join(","),
          },
        });
      } else if (!Array.isArray(result.newBadges) && result.justReachedMilestone) {
        const tier = cachedBadges?.badges.find((b) => b.milestone === result.justReachedMilestone)?.tier;
        router.push({
          pathname: "/(app)/milestone",
          params: {
            n: String(result.justReachedMilestone),
            ...(tier ? { tier } : {}),
          },
        });
      }
    } catch (err) {
      console.warn("[complete] failed:", String(err));
      const mapped = mapCheckinError(err);
      if (mapped.code === "TOO_EARLY" && mapped.remainingSeconds != null) {
        const refreshedMs = Date.now() + mapped.remainingSeconds * 1000;
        setOverrideUnlockMs(refreshedMs);
        setNowMs(Date.now());
      }
      if (mapped.code === "NOT_STARTED" || mapped.code === "ALREADY_COMPLETED") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.summary });
      }
      setCompleteError(mapped);
    } finally {
      setCompleting(false);
      setStatusLabel(null);
    }
  };

  const photoLabel = lastPhoto
    ? lastPhoto.dateIST === todayDateIST()
      ? "Today's photo"
      : `Last photo - ${formatPhotoDateIST(lastPhoto.dateIST)}`
    : null;

  const photoThumb = lastPhoto && photoLabel ? (
    <Pressable
      style={styles.photoRow}
      onPress={() => setViewerOpen(true)}
      accessibilityRole="button"
      accessibilityLabel={photoLabel}
    >
      <Image source={{ uri: lastPhoto.uri }} style={styles.thumb} />
      <AppText variant="captionMedium" color={theme.colors.textMuted}>
        {photoLabel}
      </AppText>
    </Pressable>
  ) : null;

  const photoViewer = lastPhoto ? (
    <Modal
      visible={viewerOpen}
      transparent={false}
      animationType="fade"
      onRequestClose={() => setViewerOpen(false)}
    >
      <View style={styles.viewerRoot}>
        <Pressable
          style={styles.viewerClose}
          onPress={() => setViewerOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close photo"
        >
          <Ionicons name="close-outline" size={24} color={theme.colors.text} />
        </Pressable>
        <Image source={{ uri: lastPhoto.uri }} style={styles.viewerImage} resizeMode="contain" />
        <View style={styles.viewerMeta}>
          <AppText variant="bodyMedium" color={theme.colors.text}>
            {formatPhotoDateTimeIST(lastPhoto.takenAtMs)}
          </AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Saved only on this phone.
          </AppText>
        </View>
      </View>
    </Modal>
  ) : null;

  const offlineRemainingSec =
    offlineActive && offlineActive.status === "started"
      ? estimateOfflineRemainingSeconds(
          offlineActive,
          offlineMonoNow,
          nowMs,
          summary?.minStayMinutes ?? 20,
        )
      : 0;

  // Live 1-second display countdown while offline workout is started
  useEffect(() => {
    if (!offlineActive || offlineActive.status !== "started" || offlineRemainingSec <= 0) return;
    const timer = setInterval(() => {
      setOfflineMonoNow(monotonicNow());
      setNowMs(Date.now());
    }, 1_000);
    return () => clearInterval(timer);
  }, [offlineActive, offlineRemainingSec > 0]);

  const handleCompleteOffline = async () => {
    if (!offlineActive) return;
    setCompleting(true);
    setStatusLabel("Verifying location...");
    setCompleteError(null);
    try {
      const cachedHabit = queryClient.getQueryData<GymHabit>(queryKeys.habitGym);
      if (
        !cachedHabit ||
        cachedHabit.locationLat === null ||
        cachedHabit.locationLng === null
      ) {
        setCompleteError({
          code: "GYM_SETUP_REQUIRED",
          message: "Connect to the internet once to set up your gym",
          isNetwork: false,
        });
        return;
      }

      const fix = await getVerifiedLocation({
        onStatus: (msg) => setStatusLabel(msg),
      });
      const completeFix = {
        latitude:    fix.latitude,
        longitude:   fix.longitude,
        accuracy:    fix.accuracy,
        timestampMs: fix.timestamp,
        mocked:      fix.mocked,
      };

      const localCheck = validateLocalOfflineFix(completeFix, {
        lat:     cachedHabit.locationLat,
        lng:     cachedHabit.locationLng,
        radiusM: cachedHabit.radiusM,
      });
      if (!localCheck.ok) {
        setCompleteError({
          code: localCheck.code,
          message:
            localCheck.code === "MOCK_LOCATION"
              ? "Mock location is on. Turn off fake GPS apps and try again."
              : localCheck.code === "LOW_ACCURACY"
                ? "GPS is not precise enough. Step outside or near a window and try again."
                : `You are ${localCheck.distanceMeters ?? 0} m from the gym.`,
          isNetwork: false,
        });
        return;
      }

      const gpsCheck = canCompleteOffline(
        offlineActive.startFix,
        completeFix,
        summary?.minStayMinutes ?? 20,
      );
      if (!gpsCheck.ok) {
        setCompleteError({
          code: "TOO_EARLY",
          message: `Complete unlocks in ${formatMmSs(gpsCheck.remainingSeconds)}.`,
          isNetwork: false,
          remainingSeconds: gpsCheck.remainingSeconds,
        });
        return;
      }

      await completeOfflineCheckin({ id: offlineActive.id, completeFix });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void syncOfflineCheckins();
    } catch (err) {
      setCompleteError(mapCheckinError(err));
    } finally {
      setCompleting(false);
      setStatusLabel(null);
    }
  };

  // Loading state
  if (!summary && !offlineActive && !offlineRejected) {
    return (
      <PrimaryButton onPress={() => {}} loading>
        Loading…
      </PrimaryButton>
    );
  }

  // Offline rejected banner (dismissible, shown once)
  const rejectedCard = offlineRejected ? (
    <View style={styles.errorBanner}>
      <AppText variant="caption" color={theme.colors.danger} style={styles.errorText}>
        {mapOfflineRejectMessage(offlineRejected.rejectCode)}
      </AppText>
      <Pressable
        style={styles.settingsLink}
        onPress={() => void dismissRejectedOfflineRecord(offlineRejected.id)}
      >
        <AppText variant="caption" color={theme.colors.textMuted}>
          Dismiss
        </AppText>
      </Pressable>
    </View>
  ) : null;

  // Offline ready ("Waiting to sync") — shown until synced with server
  if (offlineActive && offlineActive.status === "ready" && todayStatus !== "completed") {
    return (
      <View style={styles.startedCard}>
        <View style={styles.startedHeader}>
          <View style={styles.startedTitleRow}>
            <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.grace} />
            <AppText variant="bodySemiBold">Waiting to sync</AppText>
          </View>
          <View style={styles.tagPillAmber}>
            <AppText variant="caption" color={theme.colors.grace}>
              Waiting to sync
            </AppText>
          </View>
        </View>
        <AppText variant="caption" color={theme.colors.textMuted}>
          Saved on your phone. It counts when internet is back.
        </AppText>
        {photoThumb}
        {photoViewer}
      </View>
    );
  }

  // Offline started — live GPS/monotonic countdown
  if (offlineActive && offlineActive.status === "started" && todayStatus !== "completed") {
    const isLocked = offlineRemainingSec > 0;
    const countdownText = formatMmSs(offlineRemainingSec);
    return (
      <View style={styles.startedCard}>
        <View style={styles.startedHeader}>
          <View style={styles.startedTitleRow}>
            <Ionicons name="timer-outline" size={20} color={theme.colors.accent} />
            <AppText variant="bodySemiBold">Saved on your phone</AppText>
          </View>
          <View style={styles.tagPillMuted}>
            <AppText variant="caption" color={theme.colors.textMuted}>
              Offline
            </AppText>
          </View>
        </View>

        {photoThumb}

        {completing && statusLabel && (
          <AppText variant="caption" color={theme.colors.textMuted} style={styles.statusText}>
            {statusLabel}
          </AppText>
        )}

        {completeError && (
          <View style={styles.errorBanner}>
            <AppText variant="caption" color={theme.colors.danger} style={styles.errorText}>
              {completeError.message}
            </AppText>
          </View>
        )}

        <PrimaryButton
          onPress={() => void handleCompleteOffline()}
          loading={completing}
          disabled={isLocked || completing}
        >
          {isLocked ? countdownText : "Complete workout"}
        </PrimaryButton>
        {photoViewer}
      </View>
    );
  }

  if (!summary) {
    return (
      <View style={styles.wrap}>
        {rejectedCard}
        <PrimaryButton onPress={() => {}} loading>
          Loading…
        </PrimaryButton>
      </View>
    );
  }

  // Missing gym location
  if (!summary.hasLocation) {
    return (
      <View style={styles.wrap}>
        {rejectedCard}
        <PrimaryButton
          onPress={onSetLocation}
          icon={<Ionicons name="location-outline" size={20} color={theme.colors.text} />}
        >
          Set your gym location
        </PrimaryButton>
      </View>
    );
  }

  // Rest day
  if (summary.todayIsRestDay) {
    return (
      <View style={styles.wrap}>
        {rejectedCard}
        {photoThumb}
        <PrimaryButton onPress={() => {}} disabled>
          Rest day — recharge
        </PrimaryButton>
        {photoViewer}
      </View>
    );
  }

  // Completed
  if (todayStatus === "completed") {
    return (
      <View style={styles.wrap}>
        {rejectedCard}
        {photoThumb}
        <PrimaryButton onPress={() => {}} disabled>
          Checked in today
        </PrimaryButton>
        {photoViewer}
      </View>
    );
  }

  // Started — live countdown card + Complete button
  if (todayStatus === "started") {
    const isLocked = remainingSec > 0;
    const countdownText = formatMmSs(remainingSec);

    return (
      <View style={styles.startedCard}>
        <View style={styles.startedHeader}>
          <View style={styles.startedTitleRow}>
            <Ionicons name="timer-outline" size={20} color={theme.colors.accent} />
            <AppText variant="bodySemiBold">Workout started</AppText>
          </View>
          <AppText
            variant="captionMedium"
            color={isLocked ? theme.colors.accent : theme.colors.success}
            style={styles.timerText}
          >
            {isLocked ? countdownText : "Ready"}
          </AppText>
        </View>

        {photoThumb}

        {completing && statusLabel && (
          <AppText variant="caption" color={theme.colors.textMuted} style={styles.statusText}>
            {statusLabel}
          </AppText>
        )}

        {completeError && completeError.isNetwork && (
          <ErrorState
            title="Couldn't connect"
            message={completeError.message}
            retryLabel="Retry"
            onRetry={() => void handleComplete()}
          />
        )}

        {completeError && !completeError.isNetwork && (
          <View style={styles.errorBanner}>
            <AppText variant="caption" color={theme.colors.danger} style={styles.errorText}>
              {completeError.message}
            </AppText>
            {completeError.code === "LOCATION_DENIED" && completeError.canAskAgain === false && (
              <Pressable
                style={styles.settingsLink}
                onPress={() => void Linking.openSettings()}
              >
                <AppText variant="captionMedium" color={theme.colors.accent}>
                  Open Settings
                </AppText>
              </Pressable>
            )}
          </View>
        )}

        <PrimaryButton
          onPress={() => void handleComplete()}
          loading={completing}
          disabled={isLocked || completing}
        >
          {isLocked ? countdownText : "Complete workout"}
        </PrimaryButton>
        {photoViewer}
      </View>
    );
  }

  // None — Start check-in (photo capture -> Start API)
  return (
    <View style={styles.wrap}>
      {rejectedCard}
      {photoThumb}
      <PrimaryButton onPress={onStartPress}>
        Check in
      </PrimaryButton>
      {photoViewer}
    </View>
  );
}

const styles = StyleSheet.create({
  startedCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             12,
  },
  startedHeader: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  startedTitleRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  timerText: {
    fontFamily:  theme.fonts.headingSemi,
    fontVariant: ["tabular-nums"],
  },
  statusText: {
    textAlign: "center",
  },
  errorBanner: {
    backgroundColor: theme.colors.missedSoft,
    borderColor:     theme.colors.missedLine,
    borderWidth:     1,
    borderRadius:    theme.radius.xl,
    padding:         16,
    gap:             8,
    alignItems:      "center",
  },
  errorText: {
    textAlign:  "center",
    lineHeight: 18,
  },
  settingsLink: {
    paddingVertical:   12,
    paddingHorizontal: 12,
    minHeight:         44,
    justifyContent:    "center",
  },
  wrap: {
    gap: 12,
  },
  photoRow: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               12,
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    padding:           12,
    minHeight:         44,
  },
  thumb: {
    width:           48,
    height:          48,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surfaceRaised,
  },
  viewerRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
    justifyContent:  "center",
    alignItems:      "center",
    padding:         16,
    gap:             16,
  },
  viewerClose: {
    position:        "absolute",
    top:             52,
    right:           16,
    width:           44,
    height:          44,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
    zIndex:          10,
  },
  viewerImage: {
    width:        "100%",
    height:       "72%",
    borderRadius: theme.radius.xl,
  },
  viewerMeta: {
    alignItems: "center",
    gap:        4,
  },
  tagPillMuted: {
    paddingHorizontal: 10,
    paddingVertical:   4,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
  },
  tagPillAmber: {
    paddingHorizontal: 10,
    paddingVertical:   4,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.graceSoft,
    borderWidth:       1,
    borderColor:       theme.colors.graceLine,
  },
});
