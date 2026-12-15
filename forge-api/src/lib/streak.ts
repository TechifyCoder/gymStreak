/**
 * computeStreak — PURE function. No DB, no clock, no side effects.
 *
 * @param checkinDates - Array of "YYYY-MM-DD" strings (Asia/Kolkata) the user checked in.
 * @param today        - Today's "YYYY-MM-DD" in Asia/Kolkata.
 * @param offWeekdays  - JS weekday numbers that are rest days (0=Sun). Default [0].
 *
 * Rules:
 *   - Off-days are neutral: they never add to or break a streak and never use grace.
 *   - A normal day counts only if it has a check-in.
 *   - Each calendar month gets GRACE_DAYS_PER_MONTH (3) grace days.
 *   - While streak > 0, a missed scheduled day is forgiven if fewer than 3 days
 *     were already forgiven in that calendar month (does not add or reset streak).
 *   - A 4th miss in the same month resets streak to 0, leaving no grace for the
 *     rest of that calendar month.
 *   - Misses while streak === 0 spend no grace.
 *   - Days before the user's first check-in are never treated as missed.
 *   - Today is never a miss until the day ends.
 *   - Forgiveness is applied chronologically (earliest miss first).
 *   - Best streak = longest run ever, using the same rules.
 */

import { GRACE_DAYS_PER_MONTH, MILESTONES } from "../config/streak";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Parse "YYYY-MM-DD" into a Date at midnight UTC. */
function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

/** Format a Date as "YYYY-MM-DD". */
function fmt(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** JS weekday (0=Sun) for a "YYYY-MM-DD" string treated as UTC. */
function weekdayOfStr(s: string): number {
  return parseDate(s).getUTCDay();
}

/** Extract "YYYY-MM" calendar month key from "YYYY-MM-DD". */
function monthOf(s: string): string {
  return s.slice(0, 7);
}

/** Return the next calendar day as "YYYY-MM-DD". */
function nextDay(s: string): string {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() + 1);
  return fmt(d);
}

// ─── Milestones (imported from config/streak.ts) ─────────────────────────────

const MILESTONE_SET = new Set<number>(MILESTONES);

function nextMilestone(streak: number): { target: number; daysToGo: number } | null {
  for (const m of MILESTONES) {
    if (streak < m) return { target: m, daysToGo: m - streak };
  }
  return null; // past 365
}

function justReachedMilestone(streak: number): number | null {
  return MILESTONE_SET.has(streak) ? streak : null;
}

// ─── Core ─────────────────────────────────────────────────────────────────────

export type TodayMissOutcome = "forgiven" | "reset" | null;

export interface StreakResult {
  currentStreak:           number;
  bestStreak:              number;
  totalCheckins:           number;
  checkedInToday:          boolean;
  todayIsRestDay:          boolean;
  nextMilestone:           { target: number; daysToGo: number } | null;
  justReachedMilestone:    number | null;
  forgivenDates:           string[];
  graceUsedThisMonth:      number;
  graceRemainingThisMonth: number;
  graceAllowance:          number;
  todayMissOutcome:        TodayMissOutcome;
  /** Earliest YYYY-MM-DD date in history on which a running streak first reached each milestone. */
  milestoneDates:          Record<number, string>;
}

export function computeStreak(
  checkinDates: string[],
  today: string,
  offWeekdays: number[] = [0],
): StreakResult {
  const offSet = new Set(offWeekdays);
  const checkinSet = new Set(checkinDates);
  const todayIsRestDay = offSet.has(weekdayOfStr(today));
  const checkedInToday = checkinSet.has(today);
  const totalCheckins = checkinDates.length;

  // Edge case: no check-ins ever
  if (totalCheckins === 0) {
    return {
      currentStreak:           0,
      bestStreak:              0,
      totalCheckins:           0,
      checkedInToday:          false,
      todayIsRestDay,
      nextMilestone:           nextMilestone(0),
      justReachedMilestone:    null,
      forgivenDates:           [],
      graceUsedThisMonth:      0,
      graceRemainingThisMonth: GRACE_DAYS_PER_MONTH,
      graceAllowance:          GRACE_DAYS_PER_MONTH,
      todayMissOutcome:        null,
      milestoneDates:          {},
    };
  }

  // Sort unique dates ascending to find the first check-in
  const sorted = [...checkinSet].sort();
  const firstCheckin = sorted[0]!;

  // Single chronological pass from firstCheckin to today
  let streak = 0;
  let best = 0;
  const graceUsed: Record<string, number> = {};
  const forgivenDates: string[] = [];
  const milestoneDates: Record<number, string> = {};

  for (let d = firstCheckin; d <= today; d = nextDay(d)) {
    if (offSet.has(weekdayOfStr(d))) {
      // Off weekday is neutral (a check-in on it is ignored for counting)
      continue;
    }

    if (checkinSet.has(d)) {
      streak += 1;
      if (streak > best) best = streak;
      if (MILESTONE_SET.has(streak) && milestoneDates[streak] === undefined) {
        milestoneDates[streak] = d;
      }
    } else if (d === today) {
      // Today is not over yet — keep streak alive without spending grace
      continue;
    } else if (streak === 0) {
      // Nothing to protect — spend no grace
      continue;
    } else {
      const month = monthOf(d);
      const used = graceUsed[month] ?? 0;
      if (used < GRACE_DAYS_PER_MONTH) {
        graceUsed[month] = used + 1;
        forgivenDates.push(d);
      } else {
        streak = 0;
      }
    }
  }

  const graceUsedThisMonth = graceUsed[monthOf(today)] ?? 0;
  const graceRemainingThisMonth = Math.max(0, GRACE_DAYS_PER_MONTH - graceUsedThisMonth);

  const todayMissOutcome: TodayMissOutcome =
    !todayIsRestDay && !checkedInToday && streak > 0
      ? graceRemainingThisMonth > 0
        ? "forgiven"
        : "reset"
      : null;

  const milestone = checkedInToday ? justReachedMilestone(streak) : null;

  return {
    currentStreak: streak,
    bestStreak: best,
    totalCheckins,
    checkedInToday,
    todayIsRestDay,
    nextMilestone: nextMilestone(streak),
    justReachedMilestone: milestone,
    forgivenDates,
    graceUsedThisMonth,
    graceRemainingThisMonth,
    graceAllowance: GRACE_DAYS_PER_MONTH,
    todayMissOutcome,
    milestoneDates,
  };
}

// Re-export for the summary endpoint
export { nextMilestone as getNextMilestone, justReachedMilestone as getJustReachedMilestone };
