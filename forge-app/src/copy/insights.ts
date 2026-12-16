/**
 * Plain-language insight copy — ONE source of truth for all user-facing stats,
 * history, free-pass, badge, and reminder sentences.
 *
 * Rules:
 *   - 12 words or fewer per sentence
 *   - No jargon ("Consistency", "Scheduled days", "Best run", "Grace")
 *   - Real number in every insight sentence
 *   - Pure TypeScript: no React, Expo, or network imports.
 */

export const FREE_PASS_EXPLANATION =
  "A free pass saves your streak on a missed day. You get 3 each month.";

export const LABELS = {
  daysShowedUp: "Days you showed up",
  totalWorkouts: "Total workouts",
  longestStreakThisMonth: "Longest streak this month",
  freePass: "Free pass",
} as const;

const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

function dayWord(n: number): string {
  return n === 1 ? "day" : "days";
}

export function formatTimeFromMinutes(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function daysShowedUpLine(done: number, scheduled: number): string | null {
  if (scheduled < 7) return null;
  return `You went ${done} of the last ${scheduled} gym ${dayWord(scheduled)}.`;
}

export function thisWeekLine(done: number, scheduled: number): string {
  return `You went ${done} of ${scheduled} ${dayWord(scheduled)} this week.`;
}

export function lastWeekLine(done: number, scheduled: number): string {
  return `Last week you went ${done} of ${scheduled} ${dayWord(scheduled)}.`;
}

export function usualTimeLine(avgCheckinMinutes: number | null): string | null {
  if (avgCheckinMinutes === null || !Number.isFinite(avgCheckinMinutes)) return null;
  return `You usually go at ${formatTimeFromMinutes(avgCheckinMinutes)}.`;
}

export function bestDayLine(
  bestWeekday: { weekday: number; count: number } | null,
): string | null {
  if (!bestWeekday) return null;
  const name = WEEKDAY_NAMES[bestWeekday.weekday];
  if (!name) return null;
  return `Your best day is ${name}.`;
}

export function badgesEarnedLine(earned: number, total: number): string {
  return `You earned ${earned} of ${total} badges.`;
}

export function freePassRemainingLine(left: number, allowance = 3): string {
  return `${left} of ${allowance} free passes left this month.`;
}

export function buildingStatsLine(daysDone: number): string {
  return `Go 7 gym days to unlock stats. ${daysDone} ${dayWord(daysDone)} done.`;
}

// ─── Study plain-language formatting & insights (B3) ──────────────────────────
// Same rules: 12 words or fewer, real number in each, never decimals.

export function formatStudyDuration(totalSeconds: number): string {
  const totalMinutes = Math.max(0, Math.floor(totalSeconds / 60));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function studyThisWeekTimeLine(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  return `You studied ${formatStudyDuration(seconds)} this week.`;
}

export function studyLastWeekTimeLine(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  return `Last week you studied ${formatStudyDuration(seconds)}.`;
}

export function studyGoalDaysThisWeekLine(done: number, scheduled: number): string | null {
  if (scheduled <= 0) return null;
  return `You reached your goal on ${done} of ${scheduled} ${dayWord(scheduled)} this week.`;
}

export function studyLongestSessionLine(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  return `Your longest session was ${formatStudyDuration(seconds)}.`;
}

export function studyAvgOnStudyDaysLine(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  return `On study days you usually study ${formatStudyDuration(seconds)}.`;
}

export function studyUsualStartTimeLine(avgStartMinutes: number | null): string | null {
  if (avgStartMinutes === null || !Number.isFinite(avgStartMinutes)) return null;
  return `You usually start at ${formatTimeFromMinutes(avgStartMinutes)}.`;
}

export function studiedTodayShareLine(seconds: number): string {
  return `Studied ${formatStudyDuration(seconds)} today`;
}
