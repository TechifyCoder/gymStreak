/**
 * Date utilities — all timezone-aware logic goes here.
 * Uses Intl (built into Node 20) so no extra dependency is needed.
 */

const TZ = "Asia/Kolkata";

let nowProvider: () => Date = () => new Date();

/**
 * Returns the canonical server clock timestamp.
 * Tests can override this via setServerClockForTesting() instead of sleeping.
 */
export function serverNow(): Date {
  return nowProvider();
}

/**
 * Test-only hook to inject a deterministic server clock. Pass null to reset.
 */
export function setServerClockForTesting(fn: (() => Date) | null): void {
  nowProvider = fn ?? (() => new Date());
}

/**
 * Returns today's date string in Asia/Kolkata timezone as "YYYY-MM-DD".
 * This is the canonical "today" for all business logic.
 */
export function todayInKolkata(): string {
  return dateStringInKolkata(serverNow());
}

/**
 * Returns the hour (0..23) of a Date interpreted in Asia/Kolkata timezone.
 * Handles ICU builds that emit hour "24" at midnight.
 */
export function hourInKolkata(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour:     "2-digit",
    hour12:   false,
  }).formatToParts(date);
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  return rawHour % 24;
}

/**
 * Adds a signed number of calendar days to a "YYYY-MM-DD" date string.
 */
export function addDaysToDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns the weekday (0 = Sunday … 6 = Saturday) for a given Date
 * interpreted in the Asia/Kolkata timezone.
 */
export function weekdayOf(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
  }).formatToParts(date);
  const wd = parts.find((p) => p.type === "weekday")?.value;
  const map: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return map[wd ?? "Sun"] ?? 0;
}

/**
 * Returns the "YYYY-MM-DD" string for any Date in Asia/Kolkata timezone.
 * en-CA locale formats dates as YYYY-MM-DD natively.
 */
export function dateStringInKolkata(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year:  "numeric",
    month: "2-digit",
    day:   "2-digit",
  }).format(date);
}
