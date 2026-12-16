/**
 * useWidgetSync — keeps Android home screen widgets aligned with the summary query.
 * Mounted once in app/(app)/_layout.tsx.
 */
import { useEffect } from "react";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { hasReadyOfflineToday, subscribeOfflineQueue } from "../checkin/offlineQueue";
import { queryKeys } from "../lib/queryClient";
import type { BadgesResponse, GymSummary } from "../types/api";
import { writeSnapshot } from "./snapshot";

export function useWidgetSync(): void {
  const isRestoring = useIsRestoring();

  const summaryQuery = useQuery({
    queryKey: queryKeys.summary,
    queryFn:  () => api.get<GymSummary>("/api/v1/habits/gym/summary"),
  });

  const badgesQuery = useQuery({
    queryKey: queryKeys.badges,
    queryFn:  () => api.get<BadgesResponse>("/api/v1/habits/gym/badges"),
  });

  useEffect(() => {
    if (isRestoring) return;
    if (!summaryQuery.data) return;

    const push = () => {
      void hasReadyOfflineToday().then((readyToday) => {
        void writeSnapshot(summaryQuery.data, badgesQuery.data, readyToday);
      });
    };

    push();
    return subscribeOfflineQueue(push);
  }, [
    isRestoring,
    summaryQuery.data,
    summaryQuery.dataUpdatedAt,
    badgesQuery.data,
    badgesQuery.dataUpdatedAt,
  ]);
}
