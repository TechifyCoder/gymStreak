/**
 * getVerifiedLocation — shared GPS capture helper for BOTH Start and Complete.
 *
 * - Always requests a fresh fix at Location.Accuracy.High (never cached).
 * - Returns { latitude, longitude, accuracy, timestamp, mocked } (mocked defaults to false).
 * - If accuracy > 100m, retries up to 3 times with a 2-second gap before throwing LOW_ACCURACY.
 */
import { Platform } from "react-native";
import * as Location from "expo-location";

const MAX_ACCURACY_METERS = 100;
const MAX_ACCURACY_RETRIES = 3;
const RETRY_DELAY_MS = 2_000;
const GPS_TIMEOUT_MS = 20_000;

export interface VerifiedLocationFix {
  latitude:  number;
  longitude: number;
  accuracy:  number;
  timestamp: number;
  mocked:    boolean;
}

export type VerifiedLocationErrorCode =
  | "LOCATION_DENIED"
  | "LOCATION_SERVICES_OFF"
  | "LOCATION_TIMEOUT"
  | "LOCATION_UNAVAILABLE"
  | "LOW_ACCURACY";

export class VerifiedLocationError extends Error {
  constructor(
    public readonly code: VerifiedLocationErrorCode,
    public readonly canAskAgain?: boolean,
  ) {
    super(code);
    this.name = "VerifiedLocationError";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutCode: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutCode)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

function readMockedFlag(location: Location.LocationObject): boolean {
  if (Platform.OS !== "android") return false;
  const topLevel = (location as unknown as { mocked?: boolean }).mocked;
  const onCoords = (location.coords as unknown as { mocked?: boolean }).mocked;
  return topLevel === true || onCoords === true;
}

export async function getVerifiedLocation(options?: {
  onStatus?: (message: string) => void;
}): Promise<VerifiedLocationFix> {
  // 1. Foreground location permission
  let perm: Location.LocationPermissionResponse;
  try {
    perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) {
      perm = await Location.requestForegroundPermissionsAsync();
    }
    console.warn("[location] perm:", perm.status, "granted:", perm.granted, "canAskAgain:", perm.canAskAgain);
  } catch (err) {
    console.warn("[location] permission check failed:", String(err));
    throw new VerifiedLocationError("LOCATION_UNAVAILABLE");
  }

  if (!perm.granted) {
    throw new VerifiedLocationError("LOCATION_DENIED", perm.canAskAgain);
  }

  // 2. Device Location Services enabled
  try {
    let enabled = await Location.hasServicesEnabledAsync();
    if (!enabled && Platform.OS === "android") {
      try {
        await Location.enableNetworkProviderAsync();
      } catch (enableErr) {
        console.warn("[location] enableNetworkProviderAsync skipped:", String(enableErr));
      }
      enabled = await Location.hasServicesEnabledAsync();
    }
    if (!enabled) {
      throw new VerifiedLocationError("LOCATION_SERVICES_OFF");
    }
  } catch (err) {
    if (err instanceof VerifiedLocationError) throw err;
    console.warn("[location] hasServicesEnabledAsync failed:", String(err));
  }

  // 3. Fresh high-accuracy fix; retry up to 3 times if accuracy > 100m
  for (let attempt = 0; attempt <= MAX_ACCURACY_RETRIES; attempt++) {
    let fix: Location.LocationObject;
    try {
      fix = await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        }),
        GPS_TIMEOUT_MS,
        "GPS_TIMEOUT",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[location] getCurrentPositionAsync error:", msg);
      if (msg === "GPS_TIMEOUT") {
        throw new VerifiedLocationError("LOCATION_TIMEOUT");
      }
      throw new VerifiedLocationError("LOCATION_UNAVAILABLE");
    }

    const accuracy = fix.coords.accuracy;
    if (typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= MAX_ACCURACY_METERS) {
      return {
        latitude:  fix.coords.latitude,
        longitude: fix.coords.longitude,
        accuracy,
        timestamp: fix.timestamp,
        mocked:    readMockedFlag(fix),
      };
    }

    if (attempt < MAX_ACCURACY_RETRIES) {
      options?.onStatus?.("Getting a precise location...");
      await sleep(RETRY_DELAY_MS);
    }
  }

  throw new VerifiedLocationError("LOW_ACCURACY");
}
