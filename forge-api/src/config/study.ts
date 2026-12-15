/**
 * Study mode policy constants.
 * Single source of truth for daily goals, frame checks, and validation caps.
 */

export const STUDY_DAILY_GOAL_MINUTES = 30;
export const STUDY_DAILY_GOAL_SECONDS = STUDY_DAILY_GOAL_MINUTES * 60;

export const FRAME_INTERVAL_SECONDS = 30;
export const MIN_FRAME_RATIO = 0.6;

export const MAX_STUDY_DURATION_SECONDS = 12 * 60 * 60; // 12 hours
export const MAX_FUTURE_END_SECONDS = 5 * 60; // 5 minutes
export const MAX_START_AGE_DAYS_IST = 3; // reject if started more than 3 days ago (IST)
export const CLOCK_DRIFT_THRESHOLD_SECONDS = 120;
