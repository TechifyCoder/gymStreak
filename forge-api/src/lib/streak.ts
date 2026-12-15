/**
 * Streak engine — PURE functions. No DB, no clock, no side effects.
 *
 * Single source of truth: both `getDayStatuses()` and `computeStreak()`
 * execute `evaluateHistory()` so the calendar and the streak always agree.
 *
 * Rules:
 *   - Off-days are neutral: they never add to or break a streak and never use grace.
 *   - A check-in on a rest day is marked "done" in getDayStatuses(), while remaining
 *     neutral for streak counting (matching existing v1.0/v1.1 rules).
 *   - Each calendar month gets `graceAllowance` (default GRACE_DAYS_PER_MONTH = 3)
 *     grace days evaluated chronologically from the first check-in onward.
 *   - While streak > 0, a missed scheduled day is forgiven if fewer than
 *     `graceAllowance` days were already forgiven in that calendar month.
 *   - A miss once that month's allowance is exhausted resets streak to 0, leaving
 *     no grace for the rest of that calendar month.
 *   - Misses while streak === 0 spend no grace.
 *   - Days before the user's first check-in or after `today` are "none".
 *   - `today` is never marked "missed" while the day is still in progress.
 */

import { GRACE_DAYS_PER_MONTH, MILESTONES } from "../config/streak";

// ─── Types ────────────────────────────────────────────────────────────────────

export type DayStatus = "done" | "grace" | "missed" | "rest" | "none";

export interface DayStatusEntry {
  date:   string;
  status: DayStatus;
}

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

// ─── Pure date helpers (UTC math on YYYY-MM-DD strings) ──────────────────────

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
export function weekdayOfStr(s: string): number {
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

// ─── Shared single-pass evaluator ─────────────────────────────────────────────

interface HistoryEvaluation {
  statuses:       DayStatusEntry[];
  currentStreak:  number;
  bestStreak:     number;
  forgivenDates:  string[];
  graceUsed:      Record<string, number>;
  milestoneDates: Record<number, string>;
}

function evaluateHistory(
  checkinDates: string[],
  offWeekdays: number[],
  startDate: string,
  endDate: string,
  graceAllowance: number,
  today: string,
): HistoryEvaluation {
  const offSet = new Set(offWeekdays);
  const checkinSet = new Set(checkinDates);
  const graceUsed: Record<string, number> = {};
  const forgivenDates: string[] = [];
  const milestoneDates: Record<number, string> = {};
  const statusMap = new Map<string, DayStatus>();

  let streak = 0;
  let best = 0;

  if (checkinSet.size > 0) {
    const sorted = [...checkinSet].sort();
    const firstCheckin = sorted[0]!;
    const evalEnd = endDate < today ? endDate : today;

    // Evaluate chronologically from firstCheckin so earlier months' misses
    // properly advance streak and monthly grace usage.
    for (let d = firstCheckin; d <= evalEnd; d = nextDay(d)) {
      const isOff = offSet.has(weekdayOfStr(d));
      const hasCheckin = checkinSet.has(d);

      if (hasCheckin) {
        statusMap.set(d, "done");
        // Rest-day check-in displays as "done" but stays neutral for streak count
        if (!isOff) {
          streak += 1;
          if (streak > best) best = streak;
          if (MILESTONE_SET.has(streak) && milestoneDates[streak] === undefined) {
            milestoneDates[streak] = d;
          }
        }
      } else if (isOff) {
        statusMap.set(d, "rest");
      } else if (d === today) {
        // Today is still in progress — never mark missed or spend grace
        statusMap.set(d, "none");
      } else if (streak === 0) {
        // Nothing to protect — spend no grace
        statusMap.set(d, "missed");
      } else {
        const month = monthOf(d);
        const used = graceUsed[month] ?? 0;
        if (used < graceAllowance) {
          graceUsed[month] = used + 1;
          forgivenDates.push(d);
          statusMap.set(d, "grace");
        } else {
          streak = 0;
          statusMap.set(d, "missed");
        }
      }
    }
  }

  const statuses: DayStatusEntry[] = [];
  if (startDate <= endDate) {
    for (let d = startDate; d <= endDate; d = nextDay(d)) {
      statuses.push({ date: d, status: statusMap.get(d) ?? "none" });
    }
  }

  return {
    statuses,
    currentStreak: streak,
    bestStreak: best,
    forgivenDates,
    graceUsed,
    milestoneDates,
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Returns per-day status for every YYYY-MM-DD in [startDate, endDate].
 * Evaluates grace chronologically from the user's first check-in onward.
 *
 * @param today - Optional IST "YYYY-MM-DD" cutoff for future/pending days (defaults to endDate).
 */
export function getDayStatuses(
  checkinDates: string[],
  offWeekdays: number[],
  startDate: string,
  endDate: string,
  graceAllowance: number = GRACE_DAYS_PER_MONTH,
  today: string = endDate,
): DayStatusEntry[] {
  return evaluateHistory(
    checkinDates,
    offWeekdays,
    startDate,
    endDate,
    graceAllowance,
    today,
  ).statuses;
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

  const sorted = [...checkinSet].sort();
  const firstCheckin = sorted[0]!;

  // Single source of truth: delegate chronological evaluation to evaluateHistory
  // (the same function backing getDayStatuses).
  const evaluated = evaluateHistory(
    checkinDates,
    offWeekdays,
    firstCheckin,
    today,
    GRACE_DAYS_PER_MONTH,
    today,
  );

  const graceUsedThisMonth = evaluated.graceUsed[monthOf(today)] ?? 0;
  const graceRemainingThisMonth = Math.max(0, GRACE_DAYS_PER_MONTH - graceUsedThisMonth);

  const todayMissOutcome: TodayMissOutcome =
    !todayIsRestDay && !checkedInToday && evaluated.currentStreak > 0
      ? graceRemainingThisMonth > 0
        ? "forgiven"
        : "reset"
      : null;

  const milestone = checkedInToday ? justReachedMilestone(evaluated.currentStreak) : null;

  return {
    currentStreak:           evaluated.currentStreak,
    bestStreak:              evaluated.bestStreak,
    totalCheckins,
    checkedInToday,
    todayIsRestDay,
    nextMilestone:           nextMilestone(evaluated.currentStreak),
    justReachedMilestone:    milestone,
    forgivenDates:           evaluated.forgivenDates,
    graceUsedThisMonth,
    graceRemainingThisMonth,
    graceAllowance:          GRACE_DAYS_PER_MONTH,
    todayMissOutcome,
    milestoneDates:          evaluated.milestoneDates,
  };
}

// Re-export for the summary endpoint
export { nextMilestone as getNextMilestone, justReachedMilestone as getJustReachedMilestone };
