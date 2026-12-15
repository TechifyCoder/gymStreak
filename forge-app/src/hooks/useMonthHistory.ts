/**
 * useMonthHistory — React Query hook for GET /api/v1/habits/gym/history?month=YYYY-MM.
 *
 * - Key: ["history", month] (persisted in AsyncStorage via queryClient.ts).
 * - Past months: staleTime 1 hour.
 * - Current month: staleTime 30 seconds (invalidated after check-in).
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { queryKeys } from "../lib/queryClient";
import type { MonthHistoryResponse } from "../types/api";

const IST_TIMEZONE = "Asia/Kolkata";
export const PAST_MONTH_STALE_MS = 60 * 60 * 1_000; // 1 hour
export const CURRENT_MONTH_STALE_MS = 30_000; // 30 seconds

export function currentMonthIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
  }).format(new Date()).slice(0, 7);
}

export function todayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(new Date());
}

export function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function fetchMonthHistory(month: string): Promise<MonthHistoryResponse> {
  return api.get<MonthHistoryResponse>(
    `/api/v1/habits/gym/history?month=${encodeURIComponent(month)}`,
  );
}

export function useMonthHistory(month: string) {
  const currentMonth = currentMonthIST();
  const isPastMonth = month < currentMonth;

  return useQuery({
    queryKey:  queryKeys.history(month),
    queryFn:   () => fetchMonthHistory(month),
    staleTime: isPastMonth ? PAST_MONTH_STALE_MS : CURRENT_MONTH_STALE_MS,
  });
}
