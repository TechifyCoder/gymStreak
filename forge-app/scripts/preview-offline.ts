/**
 * Preview / sanity check script for offline check-in pure functions (Forge C3b).
 *
 * Run with:
 *   ..\forge-api\node_modules\.bin\tsx.cmd scripts/preview-offline.ts
 */
import {
  canCompleteOffline,
  computeClockDriftSeconds,
  expireStaleStartedRecords,
  mapOfflineRejectMessage,
  transitionOfflineToReady,
  transitionOfflineToRejected,
  transitionOfflineToSynced,
  upsertOfflineStartRecord,
  type OfflineCheckinRecord,
  type OfflineFix,
} from "../src/checkin/offlineQueue";

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

const t0 = Date.parse("2026-12-15T12:30:00.000Z"); // 18:00 IST
const fix = (ts: number, overrides?: Partial<OfflineFix>): OfflineFix => ({
  latitude:    22.7196,
  longitude:   75.8577,
  accuracy:    10,
  timestampMs: ts,
  mocked:      false,
  ...overrides,
});

console.log("=== Offline check-in pure checks (C3b) ===");

// 1. canCompleteOffline: 19:59 vs 20:00 by GPS time
const r1959 = canCompleteOffline(fix(t0), fix(t0 + (19 * 60 + 59) * 1000), 20);
assert(!r1959.ok && r1959.remainingSeconds === 1, "19:59 must be blocked with 1s remaining");
const r2000 = canCompleteOffline(fix(t0), fix(t0 + 20 * 60 * 1000), 20);
assert(r2000.ok && r2000.remainingSeconds === 0, "20:00 must be allowed");
console.log("  canComplete (19:59 vs 20:00): ok");

// 2. Clock drift flag over 120s
assert(computeClockDriftSeconds(t0, t0 + 120_000) === 0, "120s drift must not flag");
assert(computeClockDriftSeconds(t0, t0 + 121_000) === 121, "121s drift must flag");
assert(computeClockDriftSeconds(t0, t0 - 600_000) === -600, "-10m drift must flag");
console.log("  clockDriftSeconds threshold (>120s): ok");

// 3. One record per IST date + state transitions
const rec: OfflineCheckinRecord = {
  id:                "id-1",
  dateIST:           "2026-12-15",
  startFix:          fix(t0),
  startMonoMs:       1000,
  completeFix:       null,
  photoUri:          null,
  clockDriftSeconds: 0,
  createdAtMs:       t0,
  status:            "started",
};
const first = upsertOfflineStartRecord([], rec);
assert(first.created && first.records.length === 1, "first start creates record");
const dup = upsertOfflineStartRecord(first.records, { ...rec, id: "id-2" });
assert(!dup.created && dup.record.id === "id-1", "second start same IST date reuses record");

const ready = transitionOfflineToReady(first.records, "id-1", fix(t0 + 20 * 60_000), 150);
assert(ready[0]?.status === "ready" && ready[0]?.clockDriftSeconds === 150, "ready transition ok");
const synced = transitionOfflineToSynced(ready, "id-1");
assert(synced[0]?.status === "synced", "synced transition ok");
const rejected = transitionOfflineToRejected(ready, "id-1", "SYNC_TOO_LATE");
assert(rejected[0]?.status === "rejected" && rejected[0]?.rejectCode === "SYNC_TOO_LATE", "rejected ok");
console.log("  one record per date & transitions: ok");

// 4. Rejected message mapping
assert(
  mapOfflineRejectMessage("SYNC_TOO_LATE") === "This check-in came too late to count",
  "SYNC_TOO_LATE message must match verbatim",
);
assert(
  mapOfflineRejectMessage("MOCK_LOCATION").includes("Mock location"),
  "MOCK_LOCATION message mapped",
);
assert(
  mapOfflineRejectMessage("NOT_COMPLETED").includes("not completed"),
  "NOT_COMPLETED message mapped",
);
console.log("  rejected message mapping: ok");

// 5. Expiring stale 'started' record past end of IST day + 24h
const beforeExpiry = expireStaleStartedRecords([rec], Date.parse("2026-12-16T18:29:00.000Z"), 24);
assert(!beforeExpiry.changed && beforeExpiry.records[0]?.status === "started", "must not expire early");
const afterExpiry = expireStaleStartedRecords([rec], Date.parse("2026-12-16T18:31:00.000Z"), 24);
assert(
  afterExpiry.changed &&
    afterExpiry.records[0]?.status === "rejected" &&
    afterExpiry.records[0]?.rejectCode === "NOT_COMPLETED",
  "must expire past end-of-day + 24h",
);
console.log("  started record expiry: ok");

console.log("All offline check-in checks passed.");
