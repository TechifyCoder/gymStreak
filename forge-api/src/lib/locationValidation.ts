/**
 * validateLocation — PURE anti-cheat GPS verification helper.
 *
 * Order of checks:
 *   a) mocked === true                                       -> MOCK_LOCATION
 *   b) accuracy missing or > MAX_ACCURACY_METERS             -> LOW_ACCURACY
 *   c) timestamp age > MAX_LOCATION_AGE_SECONDS or > 10s fwd -> STALE_LOCATION
 *      (checked only when timestampMs is present for older app compatibility)
 *   d) haversine distance > radiusM                          -> NOT_IN_RADIUS
 */
import {
  MAX_ACCURACY_METERS,
  MAX_FUTURE_SKEW_SECONDS,
  MAX_LOCATION_AGE_SECONDS,
} from "../config/checkin";
import { haversineMetres } from "./haversine";

export interface LocationFixInput {
  latitude:     number;
  longitude:    number;
  accuracy?:    number | null;
  timestampMs?: number | null;
  mocked?:      boolean | null;
}

export interface GymTarget {
  lat:     number;
  lng:     number;
  radiusM: number;
}

export type LocationErrorCode =
  | "MOCK_LOCATION"
  | "LOW_ACCURACY"
  | "STALE_LOCATION"
  | "NOT_IN_RADIUS";

export type LocationValidationResult =
  | { ok: true; distanceMeters: number }
  | { ok: false; code: LocationErrorCode; distanceMeters?: number };

export function validateLocation(
  fix: LocationFixInput,
  gym: GymTarget,
  nowMs: number,
): LocationValidationResult {
  // Missing 'mocked' (older app version) defaults safely to false
  if (fix.mocked === true) {
    return { ok: false, code: "MOCK_LOCATION" };
  }

  // Missing or overly coarse accuracy -> LOW_ACCURACY
  if (
    fix.accuracy === undefined ||
    fix.accuracy === null ||
    !Number.isFinite(fix.accuracy) ||
    fix.accuracy < 0 ||
    fix.accuracy > MAX_ACCURACY_METERS
  ) {
    return { ok: false, code: "LOW_ACCURACY" };
  }

  // Freshness check applies only when the client sends a timestamp
  if (fix.timestampMs !== undefined && fix.timestampMs !== null) {
    if (!Number.isFinite(fix.timestampMs)) {
      return { ok: false, code: "STALE_LOCATION" };
    }
    const ageMs = nowMs - fix.timestampMs;
    if (ageMs > MAX_LOCATION_AGE_SECONDS * 1000) {
      return { ok: false, code: "STALE_LOCATION" };
    }
    if (fix.timestampMs - nowMs > MAX_FUTURE_SKEW_SECONDS * 1000) {
      return { ok: false, code: "STALE_LOCATION" };
    }
  }

  const rawDistance = haversineMetres(fix.latitude, fix.longitude, gym.lat, gym.lng);
  const distanceMeters = Math.round(rawDistance);

  if (rawDistance > gym.radiusM) {
    return { ok: false, code: "NOT_IN_RADIUS", distanceMeters };
  }

  return { ok: true, distanceMeters };
}
