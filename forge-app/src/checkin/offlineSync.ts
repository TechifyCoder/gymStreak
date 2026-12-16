/**
 * Serialized sync queue for offline Gym check-ins.
 *
 * - Runs via a promise queue so concurrent triggers never duplicate POSTs.
 * - Expires stale 'started' records past (end of IST day + offlineSyncMaxHours).
 * - Posts each 'ready' record to POST /api/v1/habits/gym/checkin/offline.
 * - On 200/201 -> marks 'synced', invalidates Gym queries, collects newBadges.
 * - On 4xx -> marks 'rejected' with rejectCode.
 * - On network/timeout error -> keeps 'ready' and stops to retry later.
 */
import { router } from "expo-router";
import { api, ApiError } from "../api/client";
import { queryClient, queryKeys } from "../lib/queryClient";
import type { BadgesResponse, CheckinResponse, GymSummary } from "../types/api";
import {
  OFFLINE_SYNC_MAX_HOURS,
  expireStaleStartedRecords,
  loadOfflineQueue,
  saveOfflineQueue,
  transitionOfflineToRejected,
  transitionOfflineToSynced,
} from "./offlineQueue";

const POST_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000];

export interface OfflineSyncResult {
  syncedCount:   number;
  rejectedCount: number;
  newBadges:     number[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isNetworkError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 0 &&
    (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT")
  );
}

async function postOfflineWithRetry(payload: {
  id:                string;
  start:             Record<string, unknown>;
  complete:          Record<string, unknown>;
  clockDriftSeconds: number;
}): Promise<CheckinResponse> {
  let attempt = 0;
  while (true) {
    try {
      return await api.post<CheckinResponse>("/api/v1/habits/gym/checkin/offline", payload);
    } catch (err) {
      if (!isNetworkError(err) || attempt >= POST_RETRY_DELAYS_MS.length) {
        throw err;
      }
      const delay = POST_RETRY_DELAYS_MS[attempt] ?? 5_000;
      console.warn(`[offline-checkin] sync retry ${attempt + 1}/${POST_RETRY_DELAYS_MS.length} in ${delay}ms`);
      await sleep(delay);
      attempt += 1;
    }
  }
}

function celebrateGymBadges(newBadges: number[]): void {
  if (!Array.isArray(newBadges) || newBadges.length === 0) return;
  const highest = Math.max(...newBadges);
  const cachedBadges = queryClient.getQueryData<BadgesResponse>(queryKeys.badges);
  const tier = cachedBadges?.badges.find((b) => b.milestone === highest)?.tier;
  router.push({
    pathname: "/(app)/milestone",
    params: {
      n:      String(highest),
      ...(tier ? { tier } : {}),
      unseen: newBadges.join(","),
    },
  });
}

let queuePromise: Promise<OfflineSyncResult> = Promise.resolve({
  syncedCount:   0,
  rejectedCount: 0,
  newBadges:     [],
});

export function syncOfflineCheckins(): Promise<OfflineSyncResult> {
  const run = async (): Promise<OfflineSyncResult> => {
    const result: OfflineSyncResult = {
      syncedCount:   0,
      rejectedCount: 0,
      newBadges:     [],
    };

    try {
      const cachedSummary = queryClient.getQueryData<GymSummary>(queryKeys.summary);
      const syncMaxHours = cachedSummary?.offlineSyncMaxHours ?? OFFLINE_SYNC_MAX_HOURS;

      let records = await loadOfflineQueue();
      const expiry = expireStaleStartedRecords(records, Date.now(), syncMaxHours);
      if (expiry.changed) {
        records = expiry.records;
        await saveOfflineQueue(records);
      }

      const ready = records
        .filter((r) => r.status === "ready" && r.completeFix !== null)
        .sort((a, b) => a.createdAtMs - b.createdAtMs);

      for (const rec of ready) {
        if (!rec.completeFix) continue;
        try {
          const res = await postOfflineWithRetry({
            id:                rec.id,
            start:             { ...rec.startFix },
            complete:          { ...rec.completeFix },
            clockDriftSeconds: rec.clockDriftSeconds,
          });

          records = transitionOfflineToSynced(await loadOfflineQueue(), rec.id);
          await saveOfflineQueue(records);
          result.syncedCount += 1;

          if (Array.isArray(res.newBadges) && res.newBadges.length > 0) {
            result.newBadges.push(...res.newBadges);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            console.warn(`[offline-checkin] rejected ${rec.id}: ${err.code}`);
            records = transitionOfflineToRejected(await loadOfflineQueue(), rec.id, err.code);
            await saveOfflineQueue(records);
            result.rejectedCount += 1;
            continue;
          }

          if (isNetworkError(err)) {
            break;
          }

          console.warn("[offline-checkin] sync error:", String(err));
          break;
        }
      }

      if (result.syncedCount > 0) {
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: queryKeys.summary }),
          queryClient.invalidateQueries({ queryKey: queryKeys.badges }),
          queryClient.invalidateQueries({ queryKey: queryKeys.historyRoot }),
          queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
          queryClient.invalidateQueries({ queryKey: queryKeys.checkinsRoot }),
        ]);
        if (result.newBadges.length > 0) {
          celebrateGymBadges(result.newBadges);
        }
      }
    } catch (err) {
      console.warn("[offline-checkin] queue failed:", String(err));
    }

    return result;
  };

  queuePromise = queuePromise.then(run, run);
  return queuePromise;
}
