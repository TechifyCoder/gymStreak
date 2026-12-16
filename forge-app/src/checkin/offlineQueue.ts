/**
 * Offline gym check-in queue — plain TypeScript, NO UI imports.
 *
 * - Persists under AsyncStorage key `checkin:offline`.
 * - Enforces the same local GPS rules as the backend (accuracy <= 100m, mocked false,
 *   distance <= radiusM, 20-min stay by GPS timestamps).
 * - One active record per Asia/Kolkata calendar date.
 * - Emits lightweight change notifications so Home, reminders, and widgets stay in sync.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export const OFFLINE_CHECKIN_KEY = "checkin:offline";
export const OFFLINE_MIN_STAY_MINUTES = 20;
export const OFFLINE_SYNC_MAX_HOURS = 24;
export const OFFLINE_MAX_ACCURACY_METERS = 100;
export const OFFLINE_MAX_CLOCK_DRIFT_SECONDS = 120;

const IST_TIMEZONE = "Asia/Kolkata";
const R_EARTH_M = 6_371_000;

export interface OfflineFix {
  latitude:    number;
  longitude:   number;
  accuracy:    number;
  timestampMs: number;
  mocked:      boolean;
}

export interface OfflineGymTarget {
  lat:     number;
  lng:     number;
  radiusM: number;
}

export type OfflineCheckinStatus = "started" | "ready" | "synced" | "rejected";

export interface OfflineCheckinRecord {
  id:                string;
  dateIST:           string;
  startFix:          OfflineFix;
  startMonoMs:       number;
  completeFix:       OfflineFix | null;
  photoUri:          string | null;
  clockDriftSeconds: number;
  createdAtMs:       number;
  status:            OfflineCheckinStatus;
  rejectCode?:       string;
  dismissed?:        boolean;
}

export type LocalFixValidationResult =
  | { ok: true; distanceMeters: number }
  | { ok: false; code: "MOCK_LOCATION" | "LOW_ACCURACY" | "NOT_IN_RADIUS"; distanceMeters?: number };

// ─── Pure helpers (unit-testable, no AsyncStorage / RN) ───────────────────────

export function generateOfflineUuid(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function dateInKolkata(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(new Date(ms));
}

export function haversineMetres(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R_EARTH_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Computes drift = (wallNowMs - fixTimestampMs) / 1000.
 * Returns the drift if |drift| > 120s (so the server flags it); otherwise 0.
 */
export function computeClockDriftSeconds(
  fixTimestampMs: number,
  wallNowMs: number = Date.now(),
): number {
  const drift = (wallNowMs - fixTimestampMs) / 1000;
  return Math.abs(drift) > OFFLINE_MAX_CLOCK_DRIFT_SECONDS ? Math.round(drift) : 0;
}

export function validateLocalOfflineFix(
  fix: OfflineFix,
  gym: OfflineGymTarget,
): LocalFixValidationResult {
  if (fix.mocked === true) {
    return { ok: false, code: "MOCK_LOCATION" };
  }
  if (
    !Number.isFinite(fix.accuracy) ||
    fix.accuracy < 0 ||
    fix.accuracy > OFFLINE_MAX_ACCURACY_METERS
  ) {
    return { ok: false, code: "LOW_ACCURACY" };
  }
  const raw = haversineMetres(fix.latitude, fix.longitude, gym.lat, gym.lng);
  const distanceMeters = Math.round(raw);
  if (raw > gym.radiusM) {
    return { ok: false, code: "NOT_IN_RADIUS", distanceMeters };
  }
  return { ok: true, distanceMeters };
}

/** Strictly compares GPS timestamps — never the phone wall clock. */
export function canCompleteOffline(
  startFix: OfflineFix,
  candidateFix: OfflineFix,
  minStayMinutes: number = OFFLINE_MIN_STAY_MINUTES,
): { ok: boolean; remainingSeconds: number } {
  const requiredMs = minStayMinutes * 60_000;
  const elapsedMs = candidateFix.timestampMs - startFix.timestampMs;
  if (elapsedMs >= requiredMs) {
    return { ok: true, remainingSeconds: 0 };
  }
  return {
    ok:               false,
    remainingSeconds: Math.max(1, Math.ceil((requiredMs - elapsedMs) / 1000)),
  };
}

/**
 * Display countdown from latest GPS timestamp + elapsed monotonic time.
 * Falls back to wall clock diff if the app restarted (monotonic clock reset).
 */
export function estimateOfflineRemainingSeconds(
  record: OfflineCheckinRecord,
  currentMonoMs: number,
  wallNowMs: number = Date.now(),
  minStayMinutes: number = OFFLINE_MIN_STAY_MINUTES,
): number {
  const requiredMs = minStayMinutes * 60_000;
  const elapsedMs =
    currentMonoMs >= record.startMonoMs && record.startMonoMs > 0
      ? currentMonoMs - record.startMonoMs
      : Math.max(0, wallNowMs - record.startFix.timestampMs);
  return Math.max(0, Math.ceil((requiredMs - elapsedMs) / 1000));
}

function endOfIstDayMs(dateIST: string): number {
  const [y, m, d] = dateIST.split("-").map(Number) as [number, number, number];
  // 23:59:59.999 IST = 18:29:59.999 UTC on the same calendar day
  return Date.UTC(y, m - 1, d, 18, 29, 59, 999);
}

/** Marks 'started' records past (end of IST day + syncMaxHours) as rejected NOT_COMPLETED. */
export function expireStaleStartedRecords(
  records: OfflineCheckinRecord[],
  nowMs: number,
  syncMaxHours: number = OFFLINE_SYNC_MAX_HOURS,
): { records: OfflineCheckinRecord[]; changed: boolean } {
  let changed = false;
  const next = records.map((rec) => {
    if (rec.status !== "started") return rec;
    const deadlineMs = endOfIstDayMs(rec.dateIST) + syncMaxHours * 3_600_000;
    if (nowMs > deadlineMs) {
      changed = true;
      return {
        ...rec,
        status:     "rejected" as const,
        rejectCode: "NOT_COMPLETED",
      };
    }
    return rec;
  });
  return { records: next, changed };
}

/** One active record per IST date: returns existing record if same day already has started/ready/synced. */
export function upsertOfflineStartRecord(
  records: OfflineCheckinRecord[],
  candidate: OfflineCheckinRecord,
): { records: OfflineCheckinRecord[]; record: OfflineCheckinRecord; created: boolean } {
  const existing = records.find(
    (r) =>
      r.dateIST === candidate.dateIST &&
      (r.status === "started" || r.status === "ready" || r.status === "synced"),
  );
  if (existing) {
    return { records, record: existing, created: false };
  }
  return {
    records: [...records, candidate],
    record:  candidate,
    created: true,
  };
}

export function transitionOfflineToReady(
  records: OfflineCheckinRecord[],
  id: string,
  completeFix: OfflineFix,
  clockDriftSeconds: number,
): OfflineCheckinRecord[] {
  return records.map((r) => {
    if (r.id !== id || r.status !== "started") return r;
    const worstDrift =
      Math.abs(clockDriftSeconds) > Math.abs(r.clockDriftSeconds)
        ? clockDriftSeconds
        : r.clockDriftSeconds;
    return {
      ...r,
      completeFix,
      clockDriftSeconds: worstDrift,
      status:            "ready",
    };
  });
}

export function transitionOfflineToSynced(
  records: OfflineCheckinRecord[],
  id: string,
): OfflineCheckinRecord[] {
  return records.map((r) => (r.id === id ? { ...r, status: "synced" } : r));
}

export function transitionOfflineToRejected(
  records: OfflineCheckinRecord[],
  id: string,
  rejectCode: string,
): OfflineCheckinRecord[] {
  return records.map((r) =>
    r.id === id ? { ...r, status: "rejected", rejectCode } : r,
  );
}

export function mapOfflineRejectMessage(rejectCode: string | undefined): string {
  switch (rejectCode) {
    case "SYNC_TOO_LATE":
      return "This check-in came too late to count";
    case "NOT_COMPLETED":
      return "This workout was not completed in time.";
    case "MOCK_LOCATION":
      return "Mock location is on. Turn off fake GPS apps and try again.";
    case "LOW_ACCURACY":
      return "GPS is not precise enough. Step outside or near a window and try again.";
    case "NOT_IN_RADIUS":
      return "You are outside your gym radius.";
    case "TOO_EARLY":
      return "Stay at the gym for at least 20 minutes before completing.";
    case "BAD_TIMES":
      return "Check-in times were invalid.";
    case "ALREADY_COMPLETED":
      return "Today's check-in is already completed.";
    case "REST_DAY":
      return "Today is a rest day. No check-in needed.";
    default:
      return "Offline check-in could not be counted.";
  }
}

// ─── Change subscription ──────────────────────────────────────────────────────

type QueueListener = () => void;
const listeners = new Set<QueueListener>();

export function subscribeOfflineQueue(fn: QueueListener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function emitQueueChange(): void {
  for (const fn of listeners) {
    try { fn(); } catch { }
  }
}

// ─── AsyncStorage persistence ─────────────────────────────────────────────────

export async function loadOfflineQueue(): Promise<OfflineCheckinRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_CHECKIN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineCheckinRecord[]) : [];
  } catch (err) {
    console.warn("[offline-checkin] failed to load queue:", String(err));
    return [];
  }
}

export async function saveOfflineQueue(records: OfflineCheckinRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(OFFLINE_CHECKIN_KEY, JSON.stringify(records));
    emitQueueChange();
  } catch (err) {
    console.warn("[offline-checkin] failed to save queue:", String(err));
  }
}

export function monotonicNow(): number {
  return typeof globalThis.performance?.now === "function"
    ? globalThis.performance.now()
    : 0;
}

export async function startOfflineCheckin(params: {
  startFix:    OfflineFix;
  photoUri:    string | null;
  wallNowMs?:  number;
}): Promise<OfflineCheckinRecord> {
  const wallNowMs = params.wallNowMs ?? Date.now();
  const dateIST = dateInKolkata(params.startFix.timestampMs);
  const drift = computeClockDriftSeconds(params.startFix.timestampMs, wallNowMs);
  const existing = await loadOfflineQueue();

  const candidate: OfflineCheckinRecord = {
    id:                generateOfflineUuid(),
    dateIST,
    startFix:          params.startFix,
    startMonoMs:       monotonicNow(),
    completeFix:       null,
    photoUri:          params.photoUri,
    clockDriftSeconds: drift,
    createdAtMs:       wallNowMs,
    status:            "started",
  };

  const { records, record } = upsertOfflineStartRecord(existing, candidate);
  await saveOfflineQueue(records);
  return record;
}

export async function completeOfflineCheckin(params: {
  id:           string;
  completeFix:  OfflineFix;
  wallNowMs?:   number;
}): Promise<OfflineCheckinRecord | null> {
  const wallNowMs = params.wallNowMs ?? Date.now();
  const drift = computeClockDriftSeconds(params.completeFix.timestampMs, wallNowMs);
  const existing = await loadOfflineQueue();
  const updated = transitionOfflineToReady(existing, params.id, params.completeFix, drift);
  await saveOfflineQueue(updated);
  return updated.find((r) => r.id === params.id) ?? null;
}

export async function dismissRejectedOfflineRecord(id: string): Promise<void> {
  const existing = await loadOfflineQueue();
  const next = existing.map((r) =>
    r.id === id && r.status === "rejected" ? { ...r, dismissed: true } : r,
  );
  await saveOfflineQueue(next);
}

export async function hasReadyOrSyncedOfflineToday(
  todayIST: string = dateInKolkata(Date.now()),
): Promise<boolean> {
  const queue = await loadOfflineQueue();
  return queue.some(
    (r) => r.dateIST === todayIST && (r.status === "ready" || r.status === "synced"),
  );
}

export async function hasReadyOfflineToday(
  todayIST: string = dateInKolkata(Date.now()),
): Promise<boolean> {
  const queue = await loadOfflineQueue();
  return queue.some((r) => r.dateIST === todayIST && r.status === "ready");
}
