/**
 * useStats — React Query hook for GET /api/v1/habits/gym/stats.
 *
 * - Key: ["stats"] (persisted in AsyncStorage via queryClient.ts).
 * - staleTime: 60 seconds (invalidated after a successful check-in).
 * - Inherits shared timeout/retry behavior from src/api/client.ts.
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { queryKeys, STALE_TIME_MS } from "../lib/queryClient";
import type { StatsResponse } from "../types/api";

export function fetchStats(): Promise<StatsResponse> {
  return api.get<StatsResponse>("/api/v1/habits/gym/stats");
}

export function useStats() {
  return useQuery({
    queryKey:  queryKeys.stats,
    queryFn:   fetchStats,
    staleTime: STALE_TIME_MS,
  });
}
