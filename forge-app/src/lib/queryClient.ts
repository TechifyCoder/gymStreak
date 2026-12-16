import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { QueryClient, type Query } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { ApiError } from "../api/client";

// ─── Constants ────────────────────────────────────────────────────────────────

export const STALE_TIME_MS = 60_000; // 60 seconds
export const GC_TIME_MS = 7 * 24 * 60 * 60 * 1_000; // 7 days
export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1_000; // 7 days
export const CACHE_KEY = "forge-query-cache";
export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

// ─── Query keys ───────────────────────────────────────────────────────────────

export const queryKeys = {
  summary:       ["summary"] as const,
  habitGym:      ["habit", "gym"] as const,
  badges:        ["badges"] as const,
  stats:         ["stats"] as const,
  studySummary:  ["study", "summary"] as const,
  studySessions: ["study", "sessions"] as const,
  historyRoot:      ["history"] as const,
  historyHabitRoot: (habit: "gym" | "study") => ["history", habit] as const,
  history:          (habit: "gym" | "study", month: string) => ["history", habit, month] as const,
  checkinsRoot:  ["checkins"] as const,
  checkins:      (from: string, to: string) => ["checkins", from, to] as const,
};

// Whitelist of query roots allowed in AsyncStorage persistence.
// Auth tokens and user secrets are NEVER persisted here.
const PERSISTED_QUERY_ROOTS = new Set<string>(["summary", "habit", "checkins", "badges", "history", "stats", "study"]);

export function shouldPersistQuery(query: Query): boolean {
  if (query.state.status !== "success") return false;
  const rootKey = query.queryKey[0];
  return typeof rootKey === "string" && PERSISTED_QUERY_ROOTS.has(rootKey);
}

// ─── Client & Persister ───────────────────────────────────────────────────────

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_TIME_MS,
      gcTime: GC_TIME_MS,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 2;
      },
      retryDelay: (attemptIndex) => Math.min(1_000 * 2 ** attemptIndex, 30_000),
    },
  },
});

export const asyncStoragePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: CACHE_KEY,
});

export async function clearPersistedQueryCache(): Promise<void> {
  queryClient.clear();
  try {
    await asyncStoragePersister.removeClient();
  } catch (err) {
    console.warn("[cache] failed to clear persisted query cache:", String(err));
  }
}
