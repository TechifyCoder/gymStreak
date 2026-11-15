/**
 * computeStreak — PURE function. No DB, no clock, no side effects.
 *
 * @param checkinDates - Array of "YYYY-MM-DD" strings (Asia/Kolkata) the user checked in.
 * @param today        - Today's "YYYY-MM-DD" in Asia/Kolkata.
 * @param offWeekdays  - JS weekday numbers that are rest days (0=Sun). Default [0].
 *
 * Rules:
 *   - Off-days are neutral: they never add to or break a streak.
 *   - A normal day counts only if it has a check-in.
 *   - Current streak = consecutive counted days ending at the latest completed day,
 *     skipping off-days. If today is normal and not yet checked in, the streak is
 *     still alive (don't reset until the day ends).
 *   - A missed normal day resets the streak to 0.
 *   - Days before the user's first check-in are never treated as missed.
 *   - Best streak = longest run ever, same rules.
 */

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

/** Return the previous calendar day as "YYYY-MM-DD". */
function prevDay(s: string): string {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() - 1);
  return fmt(d);
}

// ─── Milestones ───────────────────────────────────────────────────────────────

const MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365] as const;

function nextMilestone(streak: number): { target: number; daysToGo: number } | null {
  for (const m of MILESTONES) {
    if (streak < m) return { target: m, daysToGo: m - streak };
  }
  return null; // past 365
}

function justReachedMilestone(streak: number): number | null {
  return MILESTONES.includes(streak as typeof MILESTONES[number]) ? streak : null;
}

// ─── Core ─────────────────────────────────────────────────────────────────────

export interface StreakResult {
  currentStreak:        number;
  bestStreak:           number;
  totalCheckins:        number;
  checkedInToday:       boolean;
  todayIsRestDay:       boolean;
  nextMilestone:        { target: number; daysToGo: number } | null;
  justReachedMilestone: number | null;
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
      currentStreak:  0,
      bestStreak:     0,
      totalCheckins:  0,
      checkedInToday: false,
      todayIsRestDay,
      nextMilestone:  nextMilestone(0),
      justReachedMilestone: null,
    };
  }

  // Sort dates ascending
  const sorted = [...new Set(checkinDates)].sort();
  const firstCheckin = sorted[0]!;

  // Walk backwards from today to compute the current streak
  let current = 0;
  let cursor = today;

  // If today is a normal day and not checked in, the streak is "still alive"
  // — we simply skip today and start counting from yesterday.
  if (!checkedInToday && !todayIsRestDay) {
    cursor = prevDay(cursor);
  }

  // Walk backward
  while (true) {
    if (cursor < firstCheckin) break; // before first check-in — stop

    if (offSet.has(weekdayOfStr(cursor))) {
      // Rest day — skip, don't count, don't break
      cursor = prevDay(cursor);
      continue;
    }

    if (checkinSet.has(cursor)) {
      current++;
      cursor = prevDay(cursor);
    } else {
      // Normal day without check-in — streak broken
      break;
    }
  }

  // Compute best streak: scan all dates from firstCheckin to today
  let best = 0;
  let running = 0;
  let dayCursor = firstCheckin;

  while (dayCursor <= today) {
    if (offSet.has(weekdayOfStr(dayCursor))) {
      // Rest day — skip, running stays
      dayCursor = nextDay(dayCursor);
      continue;
    }

    if (checkinSet.has(dayCursor)) {
      running++;
      if (running > best) best = running;
    } else {
      // If this is today and not checked in, don't reset (streak still alive)
      if (dayCursor === today) {
        // Keep running as is — it might still be the best
      } else {
        running = 0;
      }
    }
    dayCursor = nextDay(dayCursor);
  }

  // Ensure current can't exceed best
  if (current > best) best = current;

  const milestone = checkedInToday ? justReachedMilestone(current) : null;

  return {
    currentStreak:  current,
    bestStreak:     best,
    totalCheckins,
    checkedInToday,
    todayIsRestDay,
    nextMilestone:  nextMilestone(current),
    justReachedMilestone: milestone,
  };
}

// ─── Additional helper ────────────────────────────────────────────────────────

function nextDay(s: string): string {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() + 1);
  return fmt(d);
}

// Re-export for the summary endpoint
export { nextMilestone as getNextMilestone, justReachedMilestone as getJustReachedMilestone };
