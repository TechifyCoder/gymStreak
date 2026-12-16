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
import { MapPin, Timer, X } from "lucide-react-native";

import { api } from "../api/client";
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
import type { BadgesResponse, CheckinResponse, GymSummary, TodayCheckinStatus } from "../types/api";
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

  const refreshLastPhoto = useCallback(async () => {
    const rec = await loadLastCheckinPhoto();
    setLastPhoto(rec);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLastPhoto();
    }, [refreshLastPhoto]),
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
          <X size={24} color={theme.colors.text} strokeWidth={1.75} />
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

  // Loading state
  if (!summary) {
    return (
      <PrimaryButton onPress={() => {}} loading>
        Loading…
      </PrimaryButton>
    );
  }

  // Missing gym location
  if (!summary.hasLocation) {
    return (
      <PrimaryButton
        onPress={onSetLocation}
        icon={<MapPin size={18} color={theme.colors.text} strokeWidth={1.75} />}
      >
        Set your gym location
      </PrimaryButton>
    );
  }

  // Rest day
  if (summary.todayIsRestDay) {
    return (
      <View style={styles.wrap}>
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
        {photoThumb}
        <PrimaryButton onPress={() => {}} disabled>
          Checked in today ✓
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
            <Timer size={18} color={theme.colors.accent} strokeWidth={1.75} />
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
    borderRadius:    theme.radius.md,
    padding:         12,
    gap:             6,
    alignItems:      "center",
  },
  errorText: {
    textAlign:  "center",
    lineHeight: 18,
  },
  settingsLink: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  wrap: {
    gap: 10,
  },
  photoRow: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               12,
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    padding:           10,
  },
  thumb: {
    width:        56,
    height:       56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceRaised,
  },
  viewerRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
    justifyContent:  "center",
    alignItems:      "center",
    padding:         20,
    gap:             16,
  },
  viewerClose: {
    position:        "absolute",
    top:             52,
    right:           20,
    width:           44,
    height:          44,
    borderRadius:    22,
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
    borderRadius: theme.radius.lg,
  },
  viewerMeta: {
    alignItems: "center",
    gap:        4,
  },
});
