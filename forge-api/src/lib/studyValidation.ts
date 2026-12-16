/**
 * validateStudySession — PURE validation and clamping helper.
 * No DB, no clock, no side effects.
 *
 * Rejection codes (HTTP 400):
 *   - BAD_TIMES:   ended_at <= started_at, ended_at > now + 5m, or started_at older than 3 days (IST)
 *   - TOO_LONG:    ended_at - started_at > 12 hours
 *   - BAD_NUMBERS: intervalSeconds not in [30, 60], negative values, or non-integer frameCount
 */
import {
  ALLOWED_FRAME_INTERVALS,
  CLOCK_DRIFT_THRESHOLD_SECONDS,
  MAX_FUTURE_END_SECONDS,
  MAX_START_AGE_DAYS_IST,
  MAX_STUDY_DURATION_SECONDS,
  MIN_FRAME_RATIO,
  PLANNED_SECONDS_MAX,
  PLANNED_SECONDS_MIN,
} from "../config/study";
import type { StudySessionFlags } from "../db/schema";
import { addDaysToDateStr, dateStringInKolkata } from "./date";

export interface StudySessionInput {
  startedAt:         string;
  endedAt:           string;
  verifiedSeconds:   number;
  frameCount:        number;
  intervalSeconds:   number;
  clockDriftSeconds: number;
  plannedSeconds?:   unknown;
}

export type StudyValidationErrorCode = "BAD_TIMES" | "TOO_LONG" | "BAD_NUMBERS";

export interface ValidatedStudySession {
  startedAt:       Date;
  endedAt:         Date;
  dayIst:          string;
  verifiedSeconds: number;
  frameCount:      number;
  intervalSeconds: number;
  plannedSeconds:  number | null;
  flags:           StudySessionFlags;
}

export type StudyValidationResult =
  | { ok: true; value: ValidatedStudySession }
  | { ok: false; code: StudyValidationErrorCode; message: string };

const ALLOWED_INTERVAL_SET = new Set<number>(ALLOWED_FRAME_INTERVALS);

function normalizePlannedSeconds(raw: unknown): number | null {
  if (
    typeof raw === "number" &&
    Number.isInteger(raw) &&
    raw >= PLANNED_SECONDS_MIN &&
    raw <= PLANNED_SECONDS_MAX
  ) {
    return raw;
  }
  return null;
}

export function validateStudySession(
  input: StudySessionInput,
  nowMs: number,
): StudyValidationResult {
  const startedAtMs = Date.parse(input.startedAt);
  const endedAtMs = Date.parse(input.endedAt);

  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs)) {
    return { ok: false, code: "BAD_TIMES", message: "Invalid startedAt or endedAt timestamp." };
  }

  if (endedAtMs <= startedAtMs) {
    return { ok: false, code: "BAD_TIMES", message: "endedAt must be after startedAt." };
  }

  if (endedAtMs > nowMs + MAX_FUTURE_END_SECONDS * 1000) {
    return {
      ok: false,
      code: "BAD_TIMES",
      message: "endedAt cannot be more than 5 minutes in the future.",
    };
  }

  const todayIST = dateStringInKolkata(new Date(nowMs));
  const startDayIST = dateStringInKolkata(new Date(startedAtMs));
  const oldestAllowedDayIST = addDaysToDateStr(todayIST, -MAX_START_AGE_DAYS_IST);

  if (startDayIST < oldestAllowedDayIST) {
    return {
      ok: false,
      code: "BAD_TIMES",
      message: "startedAt cannot be older than 3 days (IST).",
    };
  }

  const elapsedSeconds = (endedAtMs - startedAtMs) / 1000;
  if (elapsedSeconds > MAX_STUDY_DURATION_SECONDS) {
    return {
      ok: false,
      code: "TOO_LONG",
      message: "Study session cannot exceed 12 hours.",
    };
  }

  if (
    !ALLOWED_INTERVAL_SET.has(input.intervalSeconds) ||
    !Number.isFinite(input.verifiedSeconds) ||
    input.verifiedSeconds < 0 ||
    !Number.isFinite(input.frameCount) ||
    !Number.isInteger(input.frameCount) ||
    input.frameCount < 0 ||
    !Number.isFinite(input.clockDriftSeconds)
  ) {
    return {
      ok: false,
      code: "BAD_NUMBERS",
      message: "Invalid study session numbers.",
    };
  }

  const maxFromFrames = input.frameCount * input.intervalSeconds;
  const maxFromElapsed = Math.floor(elapsedSeconds);
  const clampedVerifiedSeconds = Math.floor(
    Math.min(input.verifiedSeconds, maxFromFrames, maxFromElapsed),
  );

  // MIN_FRAME_RATIO uses the validated interval sent by the client (30 or 60)
  const flags: StudySessionFlags = {};
  const expectedFrames = elapsedSeconds / input.intervalSeconds;
  if (input.frameCount < MIN_FRAME_RATIO * expectedFrames) {
    flags.lowFrames = true;
  }
  if (Math.abs(input.clockDriftSeconds) > CLOCK_DRIFT_THRESHOLD_SECONDS) {
    flags.clockDrift = true;
  }

  return {
    ok: true,
    value: {
      startedAt:       new Date(startedAtMs),
      endedAt:         new Date(endedAtMs),
      dayIst:          startDayIST,
      verifiedSeconds: Math.max(0, clampedVerifiedSeconds),
      frameCount:      input.frameCount,
      intervalSeconds: input.intervalSeconds,
      plannedSeconds:  normalizePlannedSeconds(input.plannedSeconds),
      flags,
    },
  };
}
