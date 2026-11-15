/**
 * Date utilities — all timezone-aware logic goes here.
 * Uses Intl (built into Node 20) so no extra dependency is needed.
 */

const TZ = "Asia/Kolkata";

/**
 * Returns today's date string in Asia/Kolkata timezone as "YYYY-MM-DD".
 * This is the canonical "today" for all business logic.
 */
export function todayInKolkata(): string {
  return dateStringInKolkata(new Date());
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
