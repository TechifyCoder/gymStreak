/**
 * Centralized anti-cheat error mapping for Start and Complete.
 * Never exposes raw server/library error strings to the UI.
 */
import { ApiError } from "../api/client";
import { VerifiedLocationError } from "./verifiedLocation";

export interface MappedCheckinError {
  code:              string;
  message:           string;
  isNetwork:         boolean;
  distanceMeters?:   number;
  radiusM?:          number;
  remainingSeconds?: number;
  canAskAgain?:      boolean;
}

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function mapCheckinError(err: unknown): MappedCheckinError {
  if (err instanceof VerifiedLocationError) {
    switch (err.code) {
      case "LOW_ACCURACY":
        return {
          code: "LOW_ACCURACY",
          message: "GPS is not precise enough. Step outside or near a window and try again.",
          isNetwork: false,
        };
      case "LOCATION_DENIED":
        return {
          code: "LOCATION_DENIED",
          message: err.canAskAgain === false
            ? "Location access is blocked. Open Settings and allow Location for Forge."
            : "Location permission is required to check in.",
          isNetwork: false,
          canAskAgain: err.canAskAgain,
        };
      case "LOCATION_SERVICES_OFF":
        return {
          code: "LOCATION_SERVICES_OFF",
          message: "Location (GPS) is turned off. Turn on Location Services and try again.",
          isNetwork: false,
        };
      case "LOCATION_TIMEOUT":
        return {
          code: "LOCATION_TIMEOUT",
          message: "GPS took too long to lock. Step outside or near a window and try again.",
          isNetwork: false,
        };
      case "LOCATION_UNAVAILABLE":
        return {
          code: "LOCATION_UNAVAILABLE",
          message: "Could not get your location. Try again.",
          isNetwork: false,
        };
    }
  }

  if (err instanceof ApiError) {
    if (err.status === 0 && (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT")) {
      return {
        code: err.code,
        message: "Waking up the server. The first open after a break can take up to a minute.",
        isNetwork: true,
      };
    }

    const distance = err.distanceMeters ?? err.distanceM;

    switch (err.code) {
      case "MOCK_LOCATION":
        return {
          code: "MOCK_LOCATION",
          message: "Mock location is on. Turn off fake GPS apps and try again.",
          isNetwork: false,
        };
      case "LOW_ACCURACY":
      case "LOW_GPS_ACCURACY":
        return {
          code: "LOW_ACCURACY",
          message: "GPS is not precise enough. Step outside or near a window and try again.",
          isNetwork: false,
        };
      case "STALE_LOCATION":
        return {
          code: "STALE_LOCATION",
          message: "Location was out of date. Try again.",
          isNetwork: false,
        };
      case "NOT_IN_RADIUS":
      case "TOO_FAR_FROM_GYM":
        return {
          code: "NOT_IN_RADIUS",
          message: distance != null
            ? `You are ${Math.round(distance)} m from the gym.`
            : "You are outside your gym radius.",
          isNetwork: false,
          distanceMeters: distance,
          radiusM: err.radiusM,
        };
      case "TOO_EARLY": {
        const remaining = err.remainingSeconds ?? 0;
        return {
          code: "TOO_EARLY",
          message: `Complete unlocks in ${formatMmSs(remaining)}.`,
          isNetwork: false,
          remainingSeconds: remaining,
        };
      }
      case "NOT_STARTED":
        return {
          code: "NOT_STARTED",
          message: "Start your check-in first.",
          isNetwork: false,
        };
      case "ALREADY_COMPLETED":
      case "ALREADY_CHECKED_IN":
        return {
          code: "ALREADY_COMPLETED",
          message: "Today's check-in is already completed.",
          isNetwork: false,
        };
      case "GYM_LOCATION_NOT_SET":
        return {
          code: "GYM_LOCATION_NOT_SET",
          message: "Set your gym location first.",
          isNetwork: false,
        };
      case "REST_DAY":
        return {
          code: "REST_DAY",
          message: "Today is a rest day. No check-in needed.",
          isNetwork: false,
        };
      case "SYNC_TOO_LATE":
        return {
          code: "SYNC_TOO_LATE",
          message: "This check-in came too late to count",
          isNetwork: false,
        };
      case "BAD_TIMES":
        return {
          code: "BAD_TIMES",
          message: "Check-in times were invalid.",
          isNetwork: false,
        };
      case "BAD_PAYLOAD":
        return {
          code: "BAD_PAYLOAD",
          message: "Check-in data was incomplete.",
          isNetwork: false,
        };
      case "NOT_COMPLETED":
        return {
          code: "NOT_COMPLETED",
          message: "This workout was not completed in time.",
          isNetwork: false,
        };
    }
  }

  return {
    code: "UNKNOWN",
    message: "Something went wrong. Please try again.",
    isNetwork: false,
  };
}
