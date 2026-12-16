/**
 * Study mode policy constants.
 * Single source of truth for per-user goals, frame intervals, and validation caps.
 */

export const STUDY_GOAL_MIN_MINUTES = 30;
export const STUDY_GOAL_MAX_MINUTES = 300;
export const STUDY_GOAL_STEP_MINUTES = 15;
export const STUDY_GOAL_DEFAULT_MINUTES = 120;
export const LEGACY_STUDY_GOAL_MINUTES = 30;
export const MAX_SESSION_HOURS = 12;

export const ALLOWED_FRAME_INTERVALS = [30, 60] as const;
export const FRAME_INTERVAL_SECONDS = 30;
export const MIN_FRAME_RATIO = 0.6;

export const PLANNED_SECONDS_MIN = 300;
export const PLANNED_SECONDS_MAX = 18_000;

export const MAX_STUDY_DURATION_SECONDS = MAX_SESSION_HOURS * 60 * 60; // 12 hours
export const MAX_FUTURE_END_SECONDS = 5 * 60; // 5 minutes
export const MAX_START_AGE_DAYS_IST = 3; // reject if started more than 3 days ago (IST)
export const CLOCK_DRIFT_THRESHOLD_SECONDS = 120;

// Backwards-compatible aliases
export const STUDY_DAILY_GOAL_MINUTES = STUDY_GOAL_DEFAULT_MINUTES;
export const STUDY_DAILY_GOAL_SECONDS = STUDY_DAILY_GOAL_MINUTES * 60;
