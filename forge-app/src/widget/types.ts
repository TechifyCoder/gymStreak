/**
 * Pure widget snapshot types — NO personal data, NO tokens, NO coordinates.
 * Only numbers, status string, and Asia/Kolkata date string.
 */

export type WidgetTodayStatus = "none" | "started" | "completed" | "rest";

export interface WidgetSnapshot {
  dateIST:       string; // "YYYY-MM-DD" in Asia/Kolkata
  streak:        number;
  bestStreak:    number;
  todayStatus:   WidgetTodayStatus;
  nextMilestone: number | null;
  daysToNext:    number | null;
  updatedAtMs:   number;
}
