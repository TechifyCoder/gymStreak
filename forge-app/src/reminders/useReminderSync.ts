/**
 * useReminderSync — keeps local notifications aligned with real streak/badge state.
 *
 * Mounted once in the signed-in app layout (app/(app)/_layout.tsx).
 * - Syncs whenever summary or badges data changes (including after check-in refetch).
 * - Re-syncs when the app returns to the foreground.
 * - Uses cached React Query data seamlessly when offline.
 */
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useIsRestoring, useQuery } from "@tanstack/react-query";

import { api } from "../api/client";
import { hasReadyOrSyncedOfflineToday, subscribeOfflineQueue } from "../checkin/offlineQueue";
import { fetchStats } from "../hooks/useStats";
import { queryKeys } from "../lib/queryClient";
import type { BadgesResponse, GymHabit, GymSummary, StatsResponse } from "../types/api";
import { buildReminderSnapshot, syncReminders } from "./reminderService";

export function useReminderSync(): void {
  const isRestoring = useIsRestoring();

  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });

  const badgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  const habitQuery = useQuery({
    queryKey: queryKeys.habitGym,
    queryFn:  () => api.get<GymHabit>("/api/v1/habits/gym"),
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.stats,
    queryFn:  fetchStats,
  });

  const latestRef = useRef<{
    summary: GymSummary | undefined;
    badges:  BadgesResponse | undefined;
    habit:   GymHabit | undefined;
    stats:   StatsResponse | undefined;
  }>({
    summary: summaryQuery.data,
    badges:  badgesQuery.data,
    habit:   habitQuery.data,
    stats:   statsQuery.data,
  });

  latestRef.current = {
    summary: summaryQuery.data,
    badges:  badgesQuery.data,
    habit:   habitQuery.data,
    stats:   statsQuery.data,
  };

  // Sync whenever cached/fetched summary, badges, habit, stats, or offline queue changes
  useEffect(() => {
    if (isRestoring) return;
    if (!summaryQuery.data) return;

    const pushSnapshot = () => {
      void hasReadyOrSyncedOfflineToday().then((offlineDone) => {
        const snapshot = buildReminderSnapshot(
          latestRef.current.summary,
          latestRef.current.badges,
          latestRef.current.habit,
          latestRef.current.stats,
          offlineDone,
        );
        void syncReminders(snapshot);
      });
    };

    pushSnapshot();
    return subscribeOfflineQueue(pushSnapshot);
  }, [
    isRestoring,
    summaryQuery.data,
    summaryQuery.dataUpdatedAt,
    badgesQuery.data,
    badgesQuery.dataUpdatedAt,
    habitQuery.data,
    statsQuery.data,
    statsQuery.dataUpdatedAt,
  ]);

  // Re-sync when app returns to the foreground
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      void hasReadyOrSyncedOfflineToday().then((offlineDone) => {
        const { summary, badges, habit, stats } = latestRef.current;
        const snapshot = buildReminderSnapshot(summary, badges, habit, stats, offlineDone);
        if (snapshot) {
          void syncReminders(snapshot);
        }
      });
    });
    return () => sub.remove();
  }, []);
}
