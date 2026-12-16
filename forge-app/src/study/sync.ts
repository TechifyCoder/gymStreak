/**
 * Study session sync queue & 14-day frame cleanup.
 *
 * - Processes `study:pending` strictly one at a time, oldest first.
 * - Retries POST /api/v1/study/sessions on network/timeout only (server is idempotent by UUID).
 * - Marks 400 BAD_TIMES / TOO_LONG as rejected (kept locally as "Not counted") and continues.
 * - Serializes concurrent syncPendingSessions() calls with a promise queue.
 * - Cleans up frame folders older than 14 days ONLY for synced or rejected sessions.
 */
import { api, ApiError } from "../api/client";
import { queryClient, queryKeys } from "../lib/queryClient";
import type { StudySessionUploadResponse } from "../types/api";
import {
  deleteSessionFrames,
  loadPendingSessions,
  updatePendingSession,
} from "./recorder";

const POST_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000];
const CLEANUP_AGE_MS = 14 * 24 * 60 * 60 * 1_000;

export interface SyncRunResult {
  syncedCount:         number;
  rejectedCount:       number;
  newBadges:           number[];
  lastErrorIsNetwork:  boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkOrTimeout(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 0 &&
    (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT")
  );
}

async function postSessionWithRetry(payload: {
  id:                string;
  startedAt:         string;
  endedAt:           string;
  verifiedSeconds:   number;
  frameCount:        number;
  intervalSeconds:   number;
  clockDriftSeconds: number;
  plannedSeconds?:   number | null;
}): Promise<StudySessionUploadResponse> {
  let attempt = 0;
  while (true) {
    try {
      return await api.post<StudySessionUploadResponse>("/api/v1/study/sessions", payload);
    } catch (err) {
      if (!isNetworkOrTimeout(err) || attempt >= POST_RETRY_DELAYS_MS.length) {
        throw err;
      }
      const delayMs = POST_RETRY_DELAYS_MS[attempt] ?? 5_000;
      console.warn(
        `[study-sync] retry ${attempt + 1}/${POST_RETRY_DELAYS_MS.length} in ${delayMs}ms`,
      );
      await sleep(delayMs);
      attempt += 1;
    }
  }
}

let syncQueue: Promise<SyncRunResult> = Promise.resolve({
  syncedCount: 0,
  rejectedCount: 0,
  newBadges: [],
  lastErrorIsNetwork: false,
});

export function syncPendingSessions(): Promise<SyncRunResult> {
  const run = async (): Promise<SyncRunResult> => {
    const result: SyncRunResult = {
      syncedCount: 0,
      rejectedCount: 0,
      newBadges: [],
      lastErrorIsNetwork: false,
    };

    try {
      const pending = await loadPendingSessions();
      const unsynced = pending
        .filter((s) => !s.synced && !s.rejected)
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

      for (const session of unsynced) {
        try {
          const res = await postSessionWithRetry({
            id:                session.id,
            startedAt:         session.startedAt,
            endedAt:           session.endedAt,
            verifiedSeconds:   session.verifiedSeconds,
            frameCount:        session.frameCount,
            intervalSeconds:   session.intervalSeconds,
            clockDriftSeconds: session.clockDriftSeconds,
            ...(session.plannedSeconds !== undefined ? { plannedSeconds: session.plannedSeconds } : {}),
          });

          await updatePendingSession(session.id, {
            synced: true,
            serverFlags: {
              ...(res.session.flags.lowFrames ? { lowFrames: true } : {}),
              ...(res.session.flags.clockDrift ? { clockDrift: true } : {}),
            },
            serverVerifiedSeconds: res.session.verified_seconds,
          });

          result.syncedCount += 1;
          if (Array.isArray(res.newBadges) && res.newBadges.length > 0) {
            result.newBadges.push(...res.newBadges);
          }
        } catch (err) {
          if (
            err instanceof ApiError &&
            err.status === 400 &&
            (err.code === "BAD_TIMES" || err.code === "TOO_LONG")
          ) {
            console.warn(`[study-sync] session ${session.id} rejected: ${err.code}`);
            await updatePendingSession(session.id, { rejected: true });
            result.rejectedCount += 1;
            continue;
          }

          if (isNetworkOrTimeout(err)) {
            result.lastErrorIsNetwork = true;
            break;
          }

          console.warn("[study-sync] upload error:", String(err));
          break;
        }
      }

      if (result.syncedCount > 0) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.studySummary });
        void queryClient.invalidateQueries({ queryKey: queryKeys.studySessions });
        void queryClient.invalidateQueries({ queryKey: queryKeys.historyHabitRoot("study") });
      }
    } catch (err) {
      console.warn("[study-sync] queue error:", String(err));
    }

    return result;
  };

  syncQueue = syncQueue.then(run, run);
  return syncQueue;
}

/**
 * Deletes frame folders older than 14 days (by session start date) ONLY for
 * synced or rejected sessions. Never touches frames of unsynced sessions.
 */
export async function cleanupOldStudyFrames(): Promise<void> {
  try {
    const cutoffMs = Date.now() - CLEANUP_AGE_MS;
    const all = await loadPendingSessions();
    for (const s of all) {
      if (!s.synced && !s.rejected) continue;
      if (s.framesDeleted) continue;
      const startedMs = Date.parse(s.startedAt);
      if (Number.isFinite(startedMs) && startedMs < cutoffMs) {
        await deleteSessionFrames(s.id);
      }
    }
  } catch (err) {
    console.warn("[study-cleanup] failed:", String(err));
  }
}
