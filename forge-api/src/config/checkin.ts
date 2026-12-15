/**
 * Anti-cheat check-in policy constants.
 * Single source of truth for minimum stay duration and GPS validation rules.
 */

const envMinStay = process.env["MIN_STAY_MINUTES"];
const parsedMinStay = envMinStay !== undefined && envMinStay !== "" ? Number(envMinStay) : NaN;

/** Minimum stay duration at the gym (minutes) before a workout can be completed. */
export const MIN_STAY_MINUTES =
  Number.isFinite(parsedMinStay) && parsedMinStay >= 0
    ? parsedMinStay
    : 20;

/** Maximum allowed GPS accuracy radius (meters). */
export const MAX_ACCURACY_METERS = 100;

/** Maximum allowed age of a GPS fix (seconds). */
export const MAX_LOCATION_AGE_SECONDS = 60;

/** Maximum allowed clock skew for a GPS fix in the future (seconds). */
export const MAX_FUTURE_SKEW_SECONDS = 10;

/**
 * Midnight crossover rule:
 * A workout belongs to the Asia/Kolkata calendar date of its start.
 * Completing a started workout from yesterday is allowed until 03:00 IST.
 */
export const MIDNIGHT_COMPLETE_CUTOFF_HOUR_IST = 3;
