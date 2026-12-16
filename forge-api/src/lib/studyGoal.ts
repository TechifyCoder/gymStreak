/**
 * Pure Study goal lookup helpers. No DB, no clock, no side effects.
 *
 * Single source of truth used by computeStreak, summary, history, and badges.
 */
import { STUDY_GOAL_DEFAULT_MINUTES } from "../config/study";

export interface StudyGoalChange {
  effectiveFrom: string; // "YYYY-MM-DD" in Asia/Kolkata
  minutes:       number;
}

/**
 * Given goal changes (sorted or unsorted) and an IST calendar date string,
 * returns the minutes of the latest change with effectiveFrom <= dateIst,
 * or defaultMinutes (STUDY_GOAL_DEFAULT_MINUTES = 120) if none apply.
 */
export function getGoalMinutesForDate(
  changes: StudyGoalChange[],
  dateIst: string,
  defaultMinutes: number = STUDY_GOAL_DEFAULT_MINUTES,
): number {
  let chosen: StudyGoalChange | null = null;
  for (const c of changes) {
    if (c.effectiveFrom <= dateIst) {
      if (!chosen || c.effectiveFrom > chosen.effectiveFrom) {
        chosen = c;
      }
    }
  }
  return chosen ? chosen.minutes : defaultMinutes;
}

/**
 * Returns sorted IST dates where SUM(verifiedSeconds) >= goalMinutes(date) * 60.
 */
export function computeStudyDoneDatesByGoal(
  rows: Array<{ dayIst: string; verifiedSeconds: number }>,
  changes: StudyGoalChange[],
): string[] {
  const totals = new Map<string, number>();
  for (const r of rows) {
    totals.set(r.dayIst, (totals.get(r.dayIst) ?? 0) + r.verifiedSeconds);
  }
  const done: string[] = [];
  for (const [day, sum] of totals.entries()) {
    const goalSeconds = getGoalMinutesForDate(changes, day) * 60;
    if (sum >= goalSeconds) done.push(day);
  }
  return done.sort();
}
