/**
 * Last Gym check-in photo persistence.
 *
 * - Stores ONLY the latest Gym proof photo at `documentDirectory + "last-checkin.jpg"`.
 * - Metadata stored in AsyncStorage key `lastCheckinPhoto`: { uri, dateIST, takenAtMs }.
 * - Never uploads photos. Never throws (photo issues must never break check-in).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";

export const LAST_PHOTO_KEY = "lastCheckinPhoto";
export const LAST_PHOTO_PATH = `${FileSystem.documentDirectory ?? ""}last-checkin.jpg`;

const IST_TIMEZONE = "Asia/Kolkata";

export interface LastCheckinPhotoRecord {
  uri:       string;
  dateIST:   string;
  takenAtMs: number;
}

export function todayDateIST(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(date);
}

/**
 * Moves the newly captured check-in photo to `last-checkin.jpg` (overwriting the old one)
 * and persists metadata in AsyncStorage. Swallows all errors silently.
 */
export async function saveLastCheckinPhoto(
  tempUri: string,
  dateIST: string = todayDateIST(),
): Promise<LastCheckinPhotoRecord | null> {
  try {
    if (!FileSystem.documentDirectory || !tempUri) return null;
    const dest = LAST_PHOTO_PATH;

    // Remove previous file first so moveAsync always succeeds on Android
    try {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    } catch { }

    try {
      await FileSystem.moveAsync({ from: tempUri, to: dest });
    } catch {
      await FileSystem.copyAsync({ from: tempUri, to: dest });
      try {
        await FileSystem.deleteAsync(tempUri, { idempotent: true });
      } catch { }
    }

    const record: LastCheckinPhotoRecord = {
      uri:       dest,
      dateIST,
      takenAtMs: Date.now(),
    };
    await AsyncStorage.setItem(LAST_PHOTO_KEY, JSON.stringify(record));
    return record;
  } catch (err) {
    console.warn("[last-photo] save failed (ignored):", String(err));
    return null;
  }
}

/**
 * Reads `lastCheckinPhoto` and verifies the file still exists on disk.
 * Returns null silently if missing or cleared.
 */
export async function loadLastCheckinPhoto(): Promise<LastCheckinPhotoRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_PHOTO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastCheckinPhotoRecord> | null;
    if (!parsed || typeof parsed.uri !== "string" || typeof parsed.dateIST !== "string") {
      return null;
    }
    const info = await FileSystem.getInfoAsync(parsed.uri);
    if (!info.exists) return null;
    return {
      uri:       parsed.uri,
      dateIST:   parsed.dateIST,
      takenAtMs: typeof parsed.takenAtMs === "number" ? parsed.takenAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function formatPhotoDateIST(dateIST: string): string {
  const parts = dateIST.split("-").map(Number);
  if (parts.length !== 3) return dateIST;
  const dt = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!, 6, 30, 0));
  if (!Number.isFinite(dt.getTime())) return dateIST;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

export function formatPhotoDateTimeIST(ms: number): string {
  const dt = new Date(ms);
  if (!Number.isFinite(dt.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day:      "numeric",
    month:    "short",
    hour:     "numeric",
    minute:   "2-digit",
    hour12:   true,
  }).format(dt);
}
