/**
 * Study mode session recorder — plain TypeScript, NO UI imports.
 *
 * - Keeps active session state in memory and persists to AsyncStorage `study:active`
 *   after every captured frame.
 * - Moves frames directly into `documentDirectory/study/<sessionId>/frame_0001.jpg`.
 * - Drift-corrected 60s scheduling from segmentStartMono (with 1 retry after 2s).
 * - Takes one final frame on End when >10s elapsed since the last frame.
 * - Preserves plannedSeconds across active session, crash recovery, and pending queue.
 * - Never counts background gap time toward elapsed seconds.
 * - Works 100% offline.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";

export const STUDY_ACTIVE_KEY = "study:active";
export const STUDY_PENDING_KEY = "study:pending";
export const STUDY_INTERVAL_SECONDS = 60;
export const STUDY_DAILY_GOAL_MINUTES = 120;
export const STUDY_DAILY_GOAL_SECONDS = STUDY_DAILY_GOAL_MINUTES * 60;
export const MAX_STUDY_RECORDING_SECONDS = 6 * 60 * 60; // 6-hour safety cap

const RETRY_CAPTURE_DELAY_MS = 2_000;
const FINAL_FRAME_MIN_GAP_MS = 10_000;
const IST_TIMEZONE = "Asia/Kolkata";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StudyFrame {
  file: string;
  tMs:  number;
}

export interface ActiveStudySession {
  id:               string;
  startedAtMs:      number;
  startMonotonicMs: number;
  frames:           StudyFrame[];
  intervalSeconds:  number;
  plannedSeconds:   number | null;
  status:           "recording" | "interrupted";
  /** Accumulated active recording time (ms) prior to the current active segment. */
  accumulatedMs:    number;
  /** Monotonic timestamp (ms) when the current active segment began. */
  segmentStartMono: number;
}

export interface PendingStudySession {
  id:                     string;
  startedAt:              string;
  endedAt:                string;
  verifiedSeconds:        number;
  frameCount:             number;
  intervalSeconds:        number;
  plannedSeconds?:        number | null;
  clockDriftSeconds:      number;
  synced:                 boolean;
  rejected?:              boolean;
  serverFlags?:           { lowFrames?: boolean; clockDrift?: boolean };
  serverVerifiedSeconds?: number;
  framesDeleted?:         boolean;
}

export interface CaptureResult {
  uri:    string;
  width?: number;
  height?: number;
}

export type CaptureFrameFn = () => Promise<CaptureResult | null>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function monotonicNow(): number {
  if (typeof globalThis.performance?.now === "function") {
    return globalThis.performance.now();
  }
  return Date.now();
}

export function generateUuidV4(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // Set RFC 4122 version 4 and variant 10 bits
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function todayDateIST(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(date);
}

function sessionDir(sessionId: string): string {
  return `${FileSystem.documentDirectory ?? ""}study/${sessionId}/`;
}

function frameFilename(indexOneBased: number): string {
  return `frame_${String(indexOneBased).padStart(4, "0")}.jpg`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Persistence helpers ──────────────────────────────────────────────────────

export async function loadActiveSession(): Promise<ActiveStudySession | null> {
  try {
    const raw = await AsyncStorage.getItem(STUDY_ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveStudySession> | null;
    if (!parsed || typeof parsed.id !== "string" || !Array.isArray(parsed.frames)) {
      return null;
    }
    return {
      id:               parsed.id,
      startedAtMs:      typeof parsed.startedAtMs === "number" ? parsed.startedAtMs : Date.now(),
      startMonotonicMs: typeof parsed.startMonotonicMs === "number" ? parsed.startMonotonicMs : 0,
      frames:           parsed.frames,
      intervalSeconds:  typeof parsed.intervalSeconds === "number" ? parsed.intervalSeconds : STUDY_INTERVAL_SECONDS,
      plannedSeconds:   typeof parsed.plannedSeconds === "number" && parsed.plannedSeconds > 0 ? parsed.plannedSeconds : null,
      status:           parsed.status === "interrupted" ? "interrupted" : "recording",
      accumulatedMs:    typeof parsed.accumulatedMs === "number" ? parsed.accumulatedMs : 0,
      segmentStartMono: typeof parsed.segmentStartMono === "number" ? parsed.segmentStartMono : monotonicNow(),
    };
  } catch (err) {
    console.warn("[study] failed to load active session:", String(err));
    return null;
  }
}

export async function saveActiveSession(session: ActiveStudySession): Promise<void> {
  try {
    await AsyncStorage.setItem(STUDY_ACTIVE_KEY, JSON.stringify(session));
  } catch (err) {
    console.warn("[study] failed to persist active session:", String(err));
  }
}

export async function clearActiveSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STUDY_ACTIVE_KEY);
  } catch (err) {
    console.warn("[study] failed to remove active session:", String(err));
  }
}

export async function loadPendingSessions(): Promise<PendingStudySession[]> {
  try {
    const raw = await AsyncStorage.getItem(STUDY_PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingStudySession[]) : [];
  } catch (err) {
    console.warn("[study] failed to load pending sessions:", String(err));
    return [];
  }
}

export async function appendPendingSession(record: PendingStudySession): Promise<void> {
  const existing = await loadPendingSessions();
  const next = existing.some((s) => s.id === record.id)
    ? existing
    : [...existing, record];
  await AsyncStorage.setItem(STUDY_PENDING_KEY, JSON.stringify(next));
}

export async function updatePendingSession(
  id: string,
  patch: Partial<PendingStudySession>,
): Promise<void> {
  const existing = await loadPendingSessions();
  const next = existing.map((s) => (s.id === id ? { ...s, ...patch } : s));
  await AsyncStorage.setItem(STUDY_PENDING_KEY, JSON.stringify(next));
}

export async function getSessionFrameFiles(sessionId: string): Promise<string[]> {
  try {
    const dir = sessionDir(sessionId);
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists || !info.isDirectory) return [];
    const entries = await FileSystem.readDirectoryAsync(dir);
    return entries
      .filter((name) => name.toLowerCase().endsWith(".jpg") || name.toLowerCase().endsWith(".jpeg"))
      .sort()
      .map((name) => `${dir}${name}`);
  } catch (err) {
    console.warn("[study] failed to read session frames:", String(err));
    return [];
  }
}

export async function deleteSessionFrames(sessionId: string): Promise<void> {
  try {
    const dir = sessionDir(sessionId);
    await FileSystem.deleteAsync(dir, { idempotent: true });
    await updatePendingSession(sessionId, { framesDeleted: true });
  } catch (err) {
    console.warn("[study] failed to delete session frames:", String(err));
  }
}

export async function getTotalStudyStorageBytes(): Promise<number> {
  try {
    const root = `${FileSystem.documentDirectory ?? ""}study/`;
    const rootInfo = await FileSystem.getInfoAsync(root);
    if (!rootInfo.exists || !rootInfo.isDirectory) return 0;
    const dirs = await FileSystem.readDirectoryAsync(root);
    let total = 0;
    for (const dirName of dirs) {
      const sub = `${root}${dirName}/`;
      const subInfo = await FileSystem.getInfoAsync(sub);
      if (!subInfo.exists || !subInfo.isDirectory) continue;
      const files = await FileSystem.readDirectoryAsync(sub);
      for (const f of files) {
        const fi = await FileSystem.getInfoAsync(`${sub}${f}`);
        if (fi.exists && typeof fi.size === "number") total += fi.size;
      }
    }
    return total;
  } catch (err) {
    console.warn("[study] failed to calculate frame storage:", String(err));
    return 0;
  }
}

export async function getTodayLocalStudySeconds(
  todayIST: string = todayDateIST(),
  onlyUnsynced = false,
): Promise<number> {
  const pending = await loadPendingSessions();
  let total = 0;
  for (const s of pending) {
    if (onlyUnsynced && (s.synced || s.rejected)) continue;
    const dt = new Date(s.startedAt);
    if (Number.isFinite(dt.getTime()) && todayDateIST(dt) === todayIST) {
      total += Math.max(0, s.verifiedSeconds);
    }
  }
  return total;
}

// ─── Crash recovery helpers ───────────────────────────────────────────────────

export async function finishUnfinishedSession(
  active: ActiveStudySession,
): Promise<PendingStudySession> {
  const lastFrame = active.frames[active.frames.length - 1];
  const endedAtMs = lastFrame ? lastFrame.tMs : active.startedAtMs;
  const elapsedSeconds = Math.max(0, Math.floor((endedAtMs - active.startedAtMs) / 1000));
  const rawVerified = active.frames.length * active.intervalSeconds;
  const verifiedSeconds = Math.min(rawVerified, elapsedSeconds);

  const record: PendingStudySession = {
    id:                active.id,
    startedAt:         new Date(active.startedAtMs).toISOString(),
    endedAt:           new Date(endedAtMs).toISOString(),
    verifiedSeconds,
    frameCount:        active.frames.length,
    intervalSeconds:   active.intervalSeconds,
    plannedSeconds:    active.plannedSeconds ?? null,
    clockDriftSeconds: 0,
    synced:            false,
  };

  await appendPendingSession(record);
  await clearActiveSession();
  return record;
}

export async function discardUnfinishedSession(active: ActiveStudySession): Promise<void> {
  try {
    const dir = sessionDir(active.id);
    if (dir) {
      await FileSystem.deleteAsync(dir, { idempotent: true });
    }
  } catch (err) {
    console.warn("[study] failed to clean up session frames:", String(err));
  }
  await clearActiveSession();
}

// ─── Live StudyRecorder class ─────────────────────────────────────────────────

export interface RecorderCallbacks {
  captureFrame: CaptureFrameFn;
  onUpdate:     (session: ActiveStudySession, elapsedSeconds: number) => void;
}

export class StudyRecorder {
  private session: ActiveStudySession;
  private captureFrame: CaptureFrameFn;
  private onUpdate: (session: ActiveStudySession, elapsedSeconds: number) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private capturing = false;
  private segmentTick = 0;

  constructor(
    callbacks: RecorderCallbacks,
    existing?: ActiveStudySession,
    plannedSeconds: number | null = null,
  ) {
    const nowWall = Date.now();
    const nowMono = monotonicNow();
    this.captureFrame = callbacks.captureFrame;
    this.onUpdate = callbacks.onUpdate;
    this.session = existing
      ? {
          ...existing,
          frames:         [...existing.frames],
          plannedSeconds: existing.plannedSeconds ?? null,
        }
      : {
          id:               generateUuidV4(),
          startedAtMs:      nowWall,
          startMonotonicMs: nowMono,
          frames:           [],
          intervalSeconds:  STUDY_INTERVAL_SECONDS,
          plannedSeconds:
            typeof plannedSeconds === "number" && plannedSeconds > 0
              ? Math.round(plannedSeconds)
              : null,
          status:           "recording",
          accumulatedMs:    0,
          segmentStartMono: nowMono,
        };
  }

  public getSession(): ActiveStudySession {
    return this.session;
  }

  public getActiveElapsedSeconds(): number {
    const liveMs =
      this.running && this.session.status === "recording"
        ? Math.max(0, monotonicNow() - this.session.segmentStartMono)
        : 0;
    return Math.floor((this.session.accumulatedMs + liveMs) / 1000);
  }

  public getVerifiedSeconds(): number {
    const fromFrames = this.session.frames.length * this.session.intervalSeconds;
    return Math.min(fromFrames, this.getActiveElapsedSeconds());
  }

  public async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.segmentTick = 0;
    this.session.status = "recording";
    this.session.segmentStartMono = monotonicNow();
    await FileSystem.makeDirectoryAsync(sessionDir(this.session.id), { intermediates: true });
    await saveActiveSession(this.session);
    this.onUpdate({ ...this.session }, this.getActiveElapsedSeconds());

    // Capture first frame immediately at start, then drift-corrected every 30s
    await this.captureWithRetry();
    this.scheduleNextTick();
  }

  public async pauseInterrupted(): Promise<void> {
    if (!this.running && this.session.status === "interrupted") return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.running) {
      this.session.accumulatedMs += Math.max(0, monotonicNow() - this.session.segmentStartMono);
    }
    this.running = false;
    this.session.status = "interrupted";
    await saveActiveSession(this.session);
    this.onUpdate({ ...this.session }, this.getActiveElapsedSeconds());
  }

  public async resume(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.segmentTick = 0;
    this.session.status = "recording";
    this.session.segmentStartMono = monotonicNow();
    await saveActiveSession(this.session);
    this.onUpdate({ ...this.session }, this.getActiveElapsedSeconds());

    await this.captureWithRetry();
    this.scheduleNextTick();
  }

  public async finish(options?: { captureFinalFrame?: boolean }): Promise<PendingStudySession> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const shouldCaptureFinal =
      options?.captureFinalFrame !== false &&
      this.running &&
      this.session.status === "recording" &&
      !this.capturing;

    if (shouldCaptureFinal) {
      const lastFrame = this.session.frames[this.session.frames.length - 1];
      const gapMs = lastFrame ? Date.now() - lastFrame.tMs : Infinity;
      if (gapMs > FINAL_FRAME_MIN_GAP_MS) {
        this.capturing = true;
        try {
          await this.captureOnce();
        } finally {
          this.capturing = false;
        }
      }
    }

    const nowWall = Date.now();
    const nowMono = monotonicNow();
    if (this.running && this.session.status === "recording") {
      this.session.accumulatedMs += Math.max(0, nowMono - this.session.segmentStartMono);
    }
    this.running = false;

    const elapsedActiveSeconds = Math.floor(this.session.accumulatedMs / 1000);
    const verifiedSeconds = Math.min(
      this.session.frames.length * this.session.intervalSeconds,
      elapsedActiveSeconds,
    );

    const monoTotalSeconds = Math.max(0, (nowMono - this.session.startMonotonicMs) / 1000);
    const wallTotalSeconds = (nowWall - this.session.startedAtMs) / 1000;
    const clockDriftSeconds = Math.round((wallTotalSeconds - monoTotalSeconds) * 100) / 100;

    const record: PendingStudySession = {
      id:                this.session.id,
      startedAt:         new Date(this.session.startedAtMs).toISOString(),
      endedAt:           new Date(nowWall).toISOString(),
      verifiedSeconds,
      frameCount:        this.session.frames.length,
      intervalSeconds:   this.session.intervalSeconds,
      plannedSeconds:    this.session.plannedSeconds ?? null,
      clockDriftSeconds,
      synced:            false,
    };

    await appendPendingSession(record);
    await clearActiveSession();
    return record;
  }

  public stopTimersOnly(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  private scheduleNextTick(): void {
    if (!this.running) return;
    this.segmentTick += 1;
    const targetMono =
      this.session.segmentStartMono + this.segmentTick * this.session.intervalSeconds * 1000;
    const delayMs = Math.max(500, Math.round(targetMono - monotonicNow()));

    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.running) return;
      void this.captureWithRetry().finally(() => {
        if (this.running) this.scheduleNextTick();
      });
    }, delayMs);
  }

  private async captureWithRetry(): Promise<void> {
    if (this.capturing || !this.running) return;
    this.capturing = true;
    try {
      let ok = await this.captureOnce();
      if (!ok && this.running) {
        await sleep(RETRY_CAPTURE_DELAY_MS);
        if (this.running) {
          ok = await this.captureOnce();
        }
      }
      if (!ok) {
        console.warn("[study] frame capture skipped after retry");
      }
    } finally {
      this.capturing = false;
    }
  }

  private async captureOnce(): Promise<boolean> {
    try {
      const pic = await this.captureFrame();
      if (!pic?.uri) return false;

      const nextIndex = this.session.frames.length + 1;
      const dest = `${sessionDir(this.session.id)}${frameFilename(nextIndex)}`;
      await FileSystem.makeDirectoryAsync(sessionDir(this.session.id), { intermediates: true });

      try {
        await FileSystem.moveAsync({ from: pic.uri, to: dest });
      } catch {
        await FileSystem.copyAsync({ from: pic.uri, to: dest });
        try { await FileSystem.deleteAsync(pic.uri, { idempotent: true }); } catch { }
      }

      this.session.frames.push({ file: dest, tMs: Date.now() });
      await saveActiveSession(this.session);
      this.onUpdate({ ...this.session }, this.getActiveElapsedSeconds());
      return true;
    } catch (err) {
      console.warn("[study] captureOnce failed:", String(err));
      return false;
    }
  }
}
