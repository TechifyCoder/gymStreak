/**
 * Pure formatting and planning helpers for Study goals and timed sessions.
 * No React, Expo, or network imports.
 */

export const STUDY_GOAL_MIN_MINUTES = 30;
export const STUDY_GOAL_MAX_MINUTES = 300;
export const STUDY_GOAL_STEP_MINUTES = 15;
export const STUDY_GOAL_DEFAULT_MINUTES = 120;
export const STUDY_BATTERY_WARN_MINUTES = 240; // 4 h

export const STUDY_GOAL_CHIP_MINUTES = [30, 60, 120, 180, 240, 300] as const;

export interface PlannerOption {
  label:   string;
  minutes: number | null; // null = No limit
}

export const BASE_PLANNER_OPTIONS: readonly PlannerOption[] = [
  { label: "25 min", minutes: 25 },
  { label: "45 min", minutes: 45 },
  { label: "1 h", minutes: 60 },
  { label: "2 h", minutes: 120 },
  { label: "No limit", minutes: null },
];

/**
 * Dev-only quick test duration (2 minutes) for testing planned-time vibration
 * and overflow without waiting 25 minutes.
 */
export const DEV_QUICK_PLAN_MINUTES = 2;

export function getPlannerOptions(isDev: boolean): PlannerOption[] {
  if (!isDev) return [...BASE_PLANNER_OPTIONS];
  return [
    { label: "2 min (dev)", minutes: DEV_QUICK_PLAN_MINUTES },
    ...BASE_PLANNER_OPTIONS,
  ];
}

/** Formats minutes like "30 min", "1 h", "1 h 30 min", "2 h". */
export function formatGoalDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

/** Formats seconds like "0 min", "45 min", "2 h 10 min". */
export function formatProgressDuration(seconds: number): string {
  const totalMinutes = Math.max(0, Math.floor(seconds / 60));
  return formatGoalDuration(totalMinutes);
}

/** Formats countdown/count-up as "mm:ss" under 1h or "h:mm:ss" at/above 1h. */
export function formatCompactTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Formats HH:MM:SS for count-up no-limit timer. */
export function formatHhMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Default session length: smaller of remaining time to goal and 2 h,
 * rounded up to 5 minutes. If goal is already met, default to 45 min.
 */
export function defaultPlannedMinutes(remainingSeconds: number, goalMet: boolean): number {
  if (goalMet || remainingSeconds <= 0) return 45;
  const roundedUp = Math.ceil(remainingSeconds / 300) * 5;
  return Math.max(5, Math.min(120, roundedUp));
}

/** Returns extra seconds past plannedSeconds, or 0 if not exceeded. */
export function computeExtraSeconds(
  verifiedSeconds: number,
  plannedSeconds: number | null | undefined,
): number {
  if (typeof plannedSeconds !== "number" || plannedSeconds <= 0) return 0;
  return verifiedSeconds > plannedSeconds ? verifiedSeconds - plannedSeconds : 0;
}

/** Formats IST wall-clock time like "6:40 PM". */
export function formatTimeIST(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour:     "numeric",
    minute:   "2-digit",
    hour12:   true,
  }).format(dt);
}
